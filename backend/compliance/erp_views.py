from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    MedicineStock,
    PurchaseInvoice,
    PurchaseItem,
    SaleBill,
    SaleBillItem,
    StockUpdateLog,
    SupplierParty,
)
from .permissions import IsPharmacyOwner
from .serializers import (
    MedicineStockSerializer,
    PurchaseInvoiceSerializer,
    SaleBillSerializer,
    SupplierPartySerializer,
)


def _to_decimal(val, default="0.00") -> Decimal:
    try:
        return Decimal(str(val if val is not None else default)).quantize(Decimal("0.01"))
    except Exception:
        return Decimal(default)


class ErpSummaryView(APIView):
    """GET /api/admin/erp/summary/ — Live billing, purchase, expiry & party ledger metrics."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def get(self, request):
        pharmacy = request.user.pharmacy
        today = timezone.localdate()
        month_start = today - timedelta(days=30)
        expiry_horizon = today + timedelta(days=90)

        today_bills = SaleBill.objects.filter(pharmacy=pharmacy, bill_date__date=today)
        month_bills = SaleBill.objects.filter(pharmacy=pharmacy, bill_date__date__gte=month_start)
        month_purchases = PurchaseInvoice.objects.filter(
            pharmacy=pharmacy, invoice_date__gte=month_start
        )

        today_sales = today_bills.aggregate(total=Sum("net_total"))["total"] or Decimal("0.00")
        month_sales = month_bills.aggregate(total=Sum("net_total"))["total"] or Decimal("0.00")
        month_purchase_total = (
            month_purchases.aggregate(total=Sum("total_amount"))["total"] or Decimal("0.00")
        )

        supplier_payable = (
            SupplierParty.objects.filter(
                pharmacy=pharmacy, party_type=SupplierParty.PartyType.SUPPLIER
            ).aggregate(total=Sum("balance_due"))["total"]
            or Decimal("0.00")
        )
        customer_receivable = (
            SupplierParty.objects.filter(
                pharmacy=pharmacy, party_type=SupplierParty.PartyType.CUSTOMER
            ).aggregate(total=Sum("balance_due"))["total"]
            or Decimal("0.00")
        )

        expired_qs = MedicineStock.objects.filter(
            pharmacy=pharmacy, expiry_date__isnull=False, expiry_date__lt=today
        ).order_by("expiry_date")
        expiring_soon_qs = MedicineStock.objects.filter(
            pharmacy=pharmacy,
            expiry_date__isnull=False,
            expiry_date__gte=today,
            expiry_date__lte=expiry_horizon,
        ).order_by("expiry_date")
        low_stock_qs = MedicineStock.objects.filter(pharmacy=pharmacy).filter(
            Q(in_stock=False) | Q(stock_quantity__gt=0, stock_quantity__lte=5)
        ).order_by("stock_quantity", "brand_name")

        recent_bills = SaleBill.objects.filter(pharmacy=pharmacy).prefetch_related("items")[:5]

        return Response(
            {
                "today_sales": float(today_sales),
                "today_bills_count": today_bills.count(),
                "month_sales": float(month_sales),
                "month_purchases": float(month_purchase_total),
                "supplier_payable": float(supplier_payable),
                "customer_receivable": float(customer_receivable),
                "expired_count": expired_qs.count(),
                "expiring_soon_count": expiring_soon_qs.count(),
                "low_stock_count": low_stock_qs.count(),
                "expired_items": MedicineStockSerializer(expired_qs[:25], many=True).data,
                "expiring_soon_items": MedicineStockSerializer(
                    expiring_soon_qs[:25], many=True
                ).data,
                "low_stock_items": MedicineStockSerializer(low_stock_qs[:25], many=True).data,
                "recent_bills": SaleBillSerializer(recent_bills, many=True).data,
            }
        )


class ErpPartyListCreateView(generics.ListCreateAPIView):
    """GET / POST /api/admin/erp/parties/ — Manage store suppliers & credit customers."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = SupplierPartySerializer
    pagination_class = None

    def get_queryset(self):
        qs = SupplierParty.objects.filter(pharmacy=self.request.user.pharmacy)
        party_type = (self.request.query_params.get("party_type") or "").strip().upper()
        if party_type in (
            SupplierParty.PartyType.SUPPLIER,
            SupplierParty.PartyType.CUSTOMER,
        ):
            qs = qs.filter(party_type=party_type)
        return qs

    def perform_create(self, serializer):
        opening = _to_decimal(serializer.validated_data.get("opening_balance", 0))
        balance = serializer.validated_data.get("balance_due")
        if balance is None:
            balance = opening
        serializer.save(pharmacy=self.request.user.pharmacy, balance_due=balance)


class ErpPartyDetailView(generics.RetrieveUpdateDestroyAPIView):
    """GET / PATCH / DELETE /api/admin/erp/parties/<id>/ — Update or delete party ledger."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = SupplierPartySerializer

    def get_queryset(self):
        return SupplierParty.objects.filter(pharmacy=self.request.user.pharmacy)


class ErpPartyPaymentView(APIView):
    """POST /api/admin/erp/parties/<id>/record-payment/ — Settle supplier/customer dues."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def post(self, request, pk):
        party = get_object_or_404(
            SupplierParty, pk=pk, pharmacy=request.user.pharmacy
        )
        amount = _to_decimal(request.data.get("amount"), "0.00")
        if amount <= 0:
            return Response(
                {"detail": "Payment amount must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        party.balance_due = max(Decimal("0.00"), party.balance_due - amount)
        party.save(update_fields=["balance_due", "updated_at"])
        return Response(SupplierPartySerializer(party).data, status=status.HTTP_200_OK)


class ErpPurchaseListCreateView(APIView):
    """GET / POST /api/admin/erp/purchases/ — Purchase invoices & auto stock sync."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def get(self, request):
        purchases = (
            PurchaseInvoice.objects.filter(pharmacy=request.user.pharmacy)
            .select_related("supplier")
            .prefetch_related("items")[:50]
        )
        return Response(PurchaseInvoiceSerializer(purchases, many=True).data)

    def post(self, request):
        serializer = PurchaseInvoiceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        pharmacy = request.user.pharmacy

        supplier = None
        if data.get("supplier_id"):
            supplier = get_object_or_404(
                SupplierParty, pk=data["supplier_id"], pharmacy=pharmacy
            )

        with transaction.atomic():
            invoice = PurchaseInvoice.objects.create(
                pharmacy=pharmacy,
                supplier=supplier,
                supplier_name=(
                    (data.get("supplier_name") or "").strip()
                    or (supplier.name if supplier else "Wholesale Supplier")
                ),
                invoice_no=data["invoice_no"].strip(),
                invoice_date=data.get("invoice_date") or timezone.localdate(),
                amount_paid=_to_decimal(data.get("amount_paid", 0)),
                notes=(data.get("notes") or "").strip(),
            )

            total_amount = Decimal("0.00")
            synced_count = 0

            for item_data in data["items"]:
                qty = int(item_data.get("qty") or 1)
                free_qty = int(item_data.get("free_qty") or 0)
                rate = _to_decimal(item_data.get("purchase_rate", 0))
                gst_pct = _to_decimal(item_data.get("gst_percent", 0))
                line_base = rate * qty
                line_total = (line_base * (Decimal("1") + gst_pct / Decimal("100"))).quantize(
                    Decimal("0.01")
                )
                total_amount += line_total

                brand = item_data["brand_name"].strip()
                mfg = (item_data.get("manufacturer_name") or "Standard Pharma").strip()
                generic = (item_data.get("generic_drug_name") or brand).strip()
                batch = (item_data.get("batch_number") or "").strip()
                expiry = item_data.get("expiry_date")
                ptr = _to_decimal(item_data.get("ptr_price") or rate or "1.00")
                if ptr <= 0:
                    ptr = Decimal("1.00")
                ptc = _to_decimal(item_data.get("ptc_price") or ptr)
                if ptc <= 0:
                    ptc = ptr
                mrp = (
                    _to_decimal(item_data["mrp_price"])
                    if item_data.get("mrp_price") is not None
                    else None
                )

                med = None
                if item_data.get("medicine_id"):
                    med = MedicineStock.objects.filter(
                        pk=item_data["medicine_id"], pharmacy=pharmacy
                    ).first()
                if med is None:
                    med = MedicineStock.objects.filter(
                        pharmacy=pharmacy,
                        brand_name__iexact=brand,
                        manufacturer_name__iexact=mfg,
                    ).first()

                units_added = max(0, qty + free_qty)
                if med:
                    med.stock_quantity = max(0, (med.stock_quantity or 0) + units_added)
                    med.in_stock = True
                    med.ptr_price = ptr
                    med.ptc_price = ptc
                    if mrp is not None:
                        med.mrp_price = mrp
                    if batch:
                        med.batch_number = batch
                    if expiry:
                        med.expiry_date = expiry
                    if generic:
                        med.generic_drug_name = generic
                    med.save()
                else:
                    med = MedicineStock.objects.create(
                        pharmacy=pharmacy,
                        brand_name=brand,
                        manufacturer_name=mfg,
                        generic_drug_name=generic,
                        batch_number=batch,
                        expiry_date=expiry,
                        ptr_price=ptr,
                        ptc_price=ptc,
                        mrp_price=mrp,
                        stock_quantity=units_added,
                        in_stock=True,
                        category="All Medicines",
                    )

                PurchaseItem.objects.create(
                    purchase=invoice,
                    medicine=med,
                    brand_name=brand,
                    manufacturer_name=mfg,
                    generic_drug_name=generic,
                    batch_number=batch,
                    expiry_date=expiry,
                    qty=qty,
                    free_qty=free_qty,
                    purchase_rate=rate,
                    ptr_price=ptr,
                    ptc_price=ptc,
                    mrp_price=mrp,
                    gst_percent=gst_pct,
                    line_total=line_total,
                )
                synced_count += 1

            invoice.total_amount = total_amount.quantize(Decimal("0.01"))
            if invoice.amount_paid > invoice.total_amount:
                invoice.amount_paid = invoice.total_amount
            invoice.balance_due = max(
                Decimal("0.00"), invoice.total_amount - invoice.amount_paid
            )
            invoice.save(update_fields=["total_amount", "amount_paid", "balance_due"])

            if supplier and invoice.balance_due > 0:
                SupplierParty.objects.filter(pk=supplier.pk).update(
                    balance_due=F("balance_due") + invoice.balance_due
                )

            pharmacy.last_stock_updated_at = timezone.now()
            pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.MANUAL,
                records_processed=synced_count,
                remarks=f"Purchase invoice {invoice.invoice_no} ({invoice.supplier_name})"[:255],
            )

        invoice.refresh_from_db()
        return Response(
            PurchaseInvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED
        )


class ErpPurchaseDetailView(generics.RetrieveDestroyAPIView):
    """GET / DELETE /api/admin/erp/purchases/<id>/ — View or remove a purchase invoice."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = PurchaseInvoiceSerializer

    def get_queryset(self):
        return PurchaseInvoice.objects.filter(pharmacy=self.request.user.pharmacy).prefetch_related(
            "items"
        )


class ErpSaleBillListCreateView(APIView):
    """GET / POST /api/admin/erp/bills/ — POS GST retail/hospital billing."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def get(self, request):
        bills = (
            SaleBill.objects.filter(pharmacy=request.user.pharmacy)
            .select_related("customer")
            .prefetch_related("items")[:50]
        )
        return Response(SaleBillSerializer(bills, many=True).data)

    def post(self, request):
        serializer = SaleBillSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        pharmacy = request.user.pharmacy

        customer = None
        if data.get("customer_id"):
            customer = get_object_or_404(
                SupplierParty, pk=data["customer_id"], pharmacy=pharmacy
            )

        with transaction.atomic():
            year = timezone.localdate().year
            prefix = f"INV-{year}-"
            existing_count = SaleBill.objects.filter(
                pharmacy=pharmacy, bill_number__startswith=prefix
            ).count()
            bill_number = f"{prefix}{existing_count + 1:04d}"

            subtotal = Decimal("0.00")
            total_gst = Decimal("0.00")

            discount_pct = _to_decimal(data.get("discount_percent", 0))
            if discount_pct < 0:
                discount_pct = Decimal("0.00")
            if discount_pct > 100:
                discount_pct = Decimal("100.00")

            bill = SaleBill.objects.create(
                pharmacy=pharmacy,
                customer=customer,
                bill_number=bill_number,
                customer_name=(
                    (data.get("customer_name") or "").strip()
                    or (customer.name if customer else "Walk-in Patient")
                ),
                customer_phone=(
                    (data.get("customer_phone") or "").strip()
                    or (customer.phone if customer else "")
                ),
                doctor_name=(data.get("doctor_name") or "").strip(),
                payment_mode=data.get("payment_mode") or SaleBill.PaymentMode.CASH,
                discount_percent=discount_pct,
                notes=(data.get("notes") or "").strip(),
            )

            for item_data in data["items"]:
                qty = max(1, int(item_data.get("qty") or 1))
                unit_price = _to_decimal(item_data.get("unit_price", 0))
                gst_pct = _to_decimal(item_data.get("gst_percent", 0))

                med = None
                if item_data.get("medicine_id"):
                    med = MedicineStock.objects.filter(
                        pk=item_data["medicine_id"], pharmacy=pharmacy
                    ).first()

                if unit_price <= 0 and med:
                    unit_price = med.ptc_price

                line_total = (unit_price * qty).quantize(Decimal("0.01"))
                subtotal += line_total
                if gst_pct > 0:
                    # PTC/MRP is typically GST-inclusive; compute embedded GST component for invoice clarity
                    taxable = line_total / (Decimal("1") + gst_pct / Decimal("100"))
                    total_gst += (line_total - taxable).quantize(Decimal("0.01"))

                SaleBillItem.objects.create(
                    bill=bill,
                    medicine=med,
                    brand_name=(item_data.get("brand_name") or (med.brand_name if med else "Medicine")).strip(),
                    batch_number=(item_data.get("batch_number") or (med.batch_number if med else "")).strip(),
                    expiry_date=item_data.get("expiry_date") or (med.expiry_date if med else None),
                    qty=qty,
                    unit_price=unit_price,
                    mrp_price=item_data.get("mrp_price") or (med.mrp_price if med else None),
                    gst_percent=gst_pct,
                    line_total=line_total,
                )

                if med and (med.stock_quantity or 0) > 0:
                    new_qty = max(0, (med.stock_quantity or 0) - qty)
                    med.stock_quantity = new_qty
                    if new_qty == 0:
                        med.in_stock = False
                    med.save(update_fields=["stock_quantity", "in_stock", "updated_at"])

            discount_amount = ((subtotal * discount_pct) / Decimal("100")).quantize(
                Decimal("0.01")
            )
            net_total = max(Decimal("0.00"), (subtotal - discount_amount).quantize(Decimal("0.01")))

            raw_paid = data.get("amount_paid")
            if raw_paid is None or raw_paid == 0:
                if bill.payment_mode == SaleBill.PaymentMode.CREDIT:
                    amount_paid = Decimal("0.00")
                else:
                    amount_paid = net_total
            else:
                amount_paid = min(net_total, _to_decimal(raw_paid))

            balance_due = max(Decimal("0.00"), net_total - amount_paid)

            bill.subtotal = subtotal.quantize(Decimal("0.01"))
            bill.discount_amount = discount_amount
            bill.gst_amount = total_gst.quantize(Decimal("0.01"))
            bill.net_total = net_total
            bill.amount_paid = amount_paid
            bill.balance_due = balance_due
            bill.save(
                update_fields=[
                    "subtotal",
                    "discount_amount",
                    "gst_amount",
                    "net_total",
                    "amount_paid",
                    "balance_due",
                ]
            )

            if customer and balance_due > 0:
                SupplierParty.objects.filter(pk=customer.pk).update(
                    balance_due=F("balance_due") + balance_due
                )

        bill.refresh_from_db()
        return Response(SaleBillSerializer(bill).data, status=status.HTTP_201_CREATED)


class ErpSaleBillDetailView(generics.RetrieveDestroyAPIView):
    """GET / DELETE /api/admin/erp/bills/<id>/ — Retrieve or delete a sale bill."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = SaleBillSerializer

    def get_queryset(self):
        return SaleBill.objects.filter(pharmacy=self.request.user.pharmacy).prefetch_related(
            "items"
        )
