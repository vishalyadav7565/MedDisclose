from decimal import Decimal
import mimetypes

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import MedicineStock, Pharmacy, StockUpdateLog
from .ocr_engine import (
    extract_stock_from_image_or_text,
    parse_flexible_expiry,
)
from .permissions import IsPlatformAdmin


class PlatformOcrExtractView(APIView):
    """
    POST /api/platform/ocr/extract/
    STRICTLY Super-Admin Only (IsPlatformAdmin). Store owners receive 403 Forbidden.
    Accepts an uploaded invoice/stock photo ('image') and/or raw 'ocr_text'
    and returns normalized medicine stock candidate rows for review.
    """

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        upload = request.FILES.get("image") or request.FILES.get("file")
        ocr_text = str(request.data.get("ocr_text") or "").strip()

        if not upload and not ocr_text:
            return Response(
                {
                    "detail": "Please upload a medicine bill/stock photo ('image') or supply 'ocr_text'."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        image_bytes = b""
        mime_type = "image/jpeg"
        if upload:
            if upload.size > 12 * 1024 * 1024:
                return Response(
                    {"detail": "Image file is too large (max 12 MB)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            image_bytes = upload.read()
            guessed_mime, _ = mimetypes.guess_type(upload.name or "")
            mime_type = getattr(upload, "content_type", None) or guessed_mime or "image/jpeg"

        try:
            result = extract_stock_from_image_or_text(
                image_bytes=image_bytes,
                mime_type=mime_type,
                ocr_text=ocr_text,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(result, status=status.HTTP_200_OK)


class PlatformOcrCommitView(APIView):
    """
    POST /api/platform/ocr/commit/
    STRICTLY Super-Admin Only (IsPlatformAdmin). Store owners receive 403 Forbidden.
    Upserts reviewed OCR stock rows directly into a selected Pharmacy's MedicineStock table.
    """

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def post(self, request):
        pharmacy_id = request.data.get("pharmacy_id")
        rows = request.data.get("rows")
        stock_mode = str(request.data.get("stock_mode") or "set").strip().lower()

        if not pharmacy_id:
            return Response(
                {"detail": "Please select a pharmacy store ('pharmacy_id')."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(rows, list) or len(rows) == 0:
            return Response(
                {"detail": "Please provide at least one stock row to update."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pharmacy = get_object_or_404(Pharmacy, pk=pharmacy_id)
        created_count = 0
        updated_count = 0
        errors = []

        with transaction.atomic():
            for idx, row in enumerate(rows, start=1):
                if not isinstance(row, dict):
                    continue
                brand_name = str(row.get("brand_name") or "").strip()[:255]
                if not brand_name:
                    errors.append(f"Row {idx}: Brand name is required.")
                    continue
                manufacturer_name = (
                    str(row.get("manufacturer_name") or "").strip()[:255]
                    or "Standard Pharma"
                )
                generic_drug_name = (
                    str(row.get("generic_drug_name") or "").strip()[:255]
                    or brand_name
                )
                batch_number = str(row.get("batch_number") or "").strip()[:80]
                category = (
                    str(row.get("category") or "All Medicines").strip()[:120]
                    or "All Medicines"
                )

                try:
                    ptr_price = Decimal(str(row.get("ptr_price") or "0")).quantize(Decimal("0.01"))
                    ptc_price = Decimal(str(row.get("ptc_price") or "0")).quantize(Decimal("0.01"))
                    if ptr_price <= 0 or ptc_price <= 0:
                        raise ValueError("Prices must be > 0")
                except Exception:
                    errors.append(f"Row {idx} ({brand_name}): Invalid PTR or PTC price.")
                    continue

                mrp_price = None
                raw_mrp = row.get("mrp_price")
                if raw_mrp not in (None, ""):
                    try:
                        mrp_dec = Decimal(str(raw_mrp)).quantize(Decimal("0.01"))
                        if mrp_dec > 0:
                            mrp_price = mrp_dec
                    except Exception:
                        errors.append(f"Row {idx} ({brand_name}): Invalid MRP price.")
                        continue

                expiry_iso = parse_flexible_expiry(row.get("expiry_date"))
                expiry_val = expiry_iso if expiry_iso else None

                try:
                    qty = max(0, int(float(row.get("stock_quantity") or 0)))
                except Exception:
                    qty = 0

                in_stock = bool(row.get("in_stock", True))

                existing = MedicineStock.objects.filter(
                    pharmacy=pharmacy,
                    brand_name__iexact=brand_name,
                    manufacturer_name__iexact=manufacturer_name,
                ).first()

                if existing:
                    existing.generic_drug_name = generic_drug_name
                    existing.ptr_price = ptr_price
                    existing.ptc_price = ptc_price
                    existing.mrp_price = mrp_price
                    if batch_number:
                        existing.batch_number = batch_number
                    if expiry_val:
                        existing.expiry_date = expiry_val
                    existing.category = category
                    if stock_mode == "add":
                        existing.stock_quantity = max(0, (existing.stock_quantity or 0) + qty)
                    else:
                        existing.stock_quantity = qty
                    existing.in_stock = in_stock
                    existing.save()
                    updated_count += 1
                else:
                    MedicineStock.objects.create(
                        pharmacy=pharmacy,
                        brand_name=brand_name,
                        manufacturer_name=manufacturer_name,
                        generic_drug_name=generic_drug_name,
                        batch_number=batch_number,
                        expiry_date=expiry_val,
                        ptr_price=ptr_price,
                        ptc_price=ptc_price,
                        mrp_price=mrp_price,
                        category=category,
                        stock_quantity=qty,
                        in_stock=in_stock,
                    )
                    created_count += 1

            total_processed = created_count + updated_count
            if total_processed > 0:
                pharmacy.last_stock_updated_at = timezone.now()
                pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
                StockUpdateLog.objects.create(
                    pharmacy=pharmacy,
                    update_type=StockUpdateLog.UpdateType.MANUAL,
                    records_processed=total_processed,
                    remarks=f"SuperAdmin OCR Photo Stock Update ({created_count} added, {updated_count} updated)",
                )

        if created_count + updated_count == 0 and errors:
            return Response(
                {
                    "detail": errors[0],
                    "errors": errors,
                    "created_count": 0,
                    "updated_count": 0,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "detail": (
                    f"Updated {pharmacy.name} stock table via OCR: "
                    f"{created_count} created, {updated_count} updated."
                ),
                "pharmacy_id": pharmacy.id,
                "pharmacy_name": pharmacy.name,
                "created_count": created_count,
                "updated_count": updated_count,
                "total_medicines": MedicineStock.objects.filter(pharmacy=pharmacy).count(),
                "errors": errors,
            },
            status=status.HTTP_200_OK,
        )
