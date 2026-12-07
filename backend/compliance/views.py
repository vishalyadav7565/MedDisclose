import csv
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from io import BytesIO
import re
import secrets

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, send_mail
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from openpyxl import Workbook
import pandas as pd
from rest_framework import filters, generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import EmailOTP, MedicineStock, Pharmacy, StockUpdateLog
from .permissions import IsPharmacyOwner
from .serializers import (
    AdminPharmacyProfileSerializer,
    LoginSerializer,
    MedicineStockSerializer,
    PharmacyDirectorySerializer,
    PharmacyPublicDetailSerializer,
    RegisterPharmacySerializer,
    SendEmailOTPSerializer,
    StockUpdateLogSerializer,
    VerifyEmailOTPSerializer,
)

HEADER_ALIASES = {
    "manufacturer": "manufacturer_name",
    "manufacturername": "manufacturer_name",
    "company": "manufacturer_name",
    "companyname": "manufacturer_name",
    "mfg": "manufacturer_name",
    "brand": "brand_name",
    "brandname": "brand_name",
    "itemname": "brand_name",
    "productname": "brand_name",
    "medicine": "brand_name",
    "generic": "generic_drug_name",
    "genericname": "generic_drug_name",
    "genericdrugname": "generic_drug_name",
    "salt": "generic_drug_name",
    "composition": "generic_drug_name",
    "ptr": "ptr_price",
    "ptrprice": "ptr_price",
    "pricetoretail": "ptr_price",
    "ptc": "ptc_price",
    "ptcprice": "ptc_price",
    "pricetoconsumer": "ptc_price",
    "mrp": "ptc_price",
    "category": "category",
    "therapeuticcategory": "category",
    "stock": "in_stock",
    "instock": "in_stock",
    "stockstatus": "in_stock",
    "status": "in_stock",
    "availability": "in_stock",
}


def _normalize_header(col_name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]", "", str(col_name or "").strip().lower())
    return HEADER_ALIASES.get(cleaned, cleaned)


def _parse_decimal(raw_val) -> Decimal:
    text = str(raw_val or "").strip()
    text = text.replace("₹", "").replace(",", "").strip()
    if not text or text.lower() in ("nan", "none", "null"):
        raise InvalidOperation("Empty price")
    val = Decimal(text)
    if val <= 0:
        raise InvalidOperation("Price must be > 0")
    return val.quantize(Decimal("0.01"))


def _parse_in_stock(raw_val) -> bool:
    if raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val)):
        return True
    if isinstance(raw_val, bool):
        return raw_val
    text = str(raw_val).strip().lower()
    if text in ("", "nan", "none"):
        return True
    if any(tok in text for tok in ("out", "false", "0", "no", "unavail", "nil")):
        return False
    return True


def _issue_tokens_for_user(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {
        "refresh": str(refresh),
        "access": str(refresh.access_token),
    }


def _send_pharmacy_portal_email(pharmacy: Pharmacy, recipient_email: str = "") -> bool:
    target_email = (recipient_email or pharmacy.email or pharmacy.owner.email or "").strip()
    if not target_email:
        return False

    frontend_base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    public_url = f"{frontend_base}/{pharmacy.slug}/home"
    backpanel_url = f"{frontend_base}/admin"
    login_url = f"{frontend_base}/login"
    standee_url = f"{frontend_base}/admin/standee"

    subject = f"MedDisclose UP — {pharmacy.name} Portal, QR Code & Backpanel Link"
    text_body = (
        f"Namaste {pharmacy.license_holder_name},\n\n"
        f"Your pharmacy '{pharmacy.name}' is now live on MedDisclose UP (UPFSDA Order 01/10/2026).\n\n"
        f"1. Owner Backpanel Link (Update Profile, Upload Weekly Stock & Print QR):\n"
        f"   {backpanel_url}\n"
        f"   Login Page: {login_url}\n\n"
        f"2. Counter QR Standee & Printable Poster:\n"
        f"   {standee_url}\n\n"
        f"3. Public Customer QR Disclosure URL:\n"
        f"   {public_url}\n\n"
        f"Store Details:\n"
        f"- Drug License No.: {pharmacy.license_no}\n"
        f"- Store Slug: {pharmacy.slug}\n"
        f"- Location: {pharmacy.district}, {pharmacy.state} {pharmacy.pincode}\n\n"
        f"Your generated Counter QR Code PNG is attached to this email.\n"
    )
    html_body = (
        f"<div style='font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a'>"
        f"<h2 style='color:#047857'>Welcome to MedDisclose UP — {pharmacy.name}</h2>"
        f"<p>Your UPFSDA Public Self-Disclosure Portal and Counter QR Code are active.</p>"
        f"<div style='background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;margin:16px 0'>"
        f"<p style='margin:0 0 8px'><strong>Owner Backpanel Link:</strong> <a href='{backpanel_url}'>{backpanel_url}</a></p>"
        f"<p style='margin:0 0 8px'><strong>Login Page:</strong> <a href='{login_url}'>{login_url}</a></p>"
        f"<p style='margin:0 0 8px'><strong>Printable QR Standee:</strong> <a href='{standee_url}'>{standee_url}</a></p>"
        f"<p style='margin:0'><strong>Public QR Store URL:</strong> <a href='{public_url}'>{public_url}</a></p>"
        f"</div>"
        f"<p style='font-size:13px;color:#475569'>License: <strong>{pharmacy.license_no}</strong> | Store Slug: <strong>{pharmacy.slug}</strong></p>"
        f"<p style='font-size:13px;color:#475569'>Your printable Counter QR Code PNG is attached to this email.</p>"
        f"</div>"
    )

    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[target_email],
    )
    msg.attach_alternative(html_body, "text/html")

    if pharmacy.qr_code:
        try:
            with pharmacy.qr_code.open("rb") as fh:
                msg.attach(f"{pharmacy.slug}_counter_qr.png", fh.read(), "image/png")
        except Exception:
            pass

    msg.send(fail_silently=False)
    return True


# ---------------------------------------------------------------------------
# A. Public Zero-Login Endpoints
# ---------------------------------------------------------------------------


class HealthCheckView(APIView):
    """GET /api/health/ — Lightweight container healthcheck."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "ok"}, status=status.HTTP_200_OK)


class PublicPharmacyDirectoryView(generics.ListAPIView):
    """GET /api/public/directory/ — List active registered pharmacies with search & filters."""

    permission_classes = [AllowAny]
    serializer_class = PharmacyDirectorySerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "district", "license_no", "slug", "address"]
    ordering_fields = ["name", "district", "last_stock_updated_at", "created_at"]
    ordering = ["name"]

    def get_queryset(self):
        qs = Pharmacy.objects.filter(is_active=True).prefetch_related("pharmacists")
        district = self.request.query_params.get("district")
        pharmacy_type = self.request.query_params.get("pharmacy_type")
        if district:
            qs = qs.filter(district__iexact=district.strip())
        if pharmacy_type:
            qs = qs.filter(pharmacy_type__iexact=pharmacy_type.strip())
        return qs


class PublicStoreDetailView(APIView):
    """GET /api/public/store/<slug>/ — Full UPFSDA disclosure payload for QR scan."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        pharmacy = get_object_or_404(
            Pharmacy.objects.prefetch_related("pharmacists"),
            slug__iexact=slug.strip(),
            is_active=True,
        )
        serializer = PharmacyPublicDetailSerializer(
            pharmacy, context={"request": request}
        )
        return Response(serializer.data)


class PublicStoreMedicinesView(generics.ListAPIView):
    """GET /api/public/store/<slug>/medicines/ — Paginated & searchable medicine list."""

    permission_classes = [AllowAny]
    serializer_class = MedicineStockSerializer
    filter_backends = [filters.OrderingFilter]
    ordering_fields = [
        "brand_name",
        "manufacturer_name",
        "ptr_price",
        "ptc_price",
        "updated_at",
    ]
    ordering = ["brand_name"]

    def get_queryset(self):
        slug = self.kwargs["slug"].strip()
        pharmacy = get_object_or_404(Pharmacy, slug__iexact=slug, is_active=True)
        qs = MedicineStock.objects.filter(pharmacy=pharmacy)

        search = (self.request.query_params.get("search") or "").strip()
        manufacturer = (self.request.query_params.get("manufacturer") or "").strip()
        category = (self.request.query_params.get("category") or "").strip()
        in_stock = (self.request.query_params.get("in_stock") or "").strip().lower()

        if search:
            qs = qs.filter(
                Q(brand_name__icontains=search)
                | Q(generic_drug_name__icontains=search)
                | Q(manufacturer_name__icontains=search)
            )
        if manufacturer and manufacturer.lower() != "all manufacturers":
            qs = qs.filter(manufacturer_name__iexact=manufacturer)
        if category and category.lower() != "all medicines":
            qs = qs.filter(category__iexact=category)
        if in_stock in ("true", "1", "yes"):
            qs = qs.filter(in_stock=True)
        elif in_stock in ("false", "0", "no"):
            qs = qs.filter(in_stock=False)

        return qs


# ---------------------------------------------------------------------------
# B. Authentication & Onboarding Endpoints
# ---------------------------------------------------------------------------


class SendEmailOTPView(APIView):
    """POST /api/auth/send-email-otp/ — Send a 6-digit registration OTP to email."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = SendEmailOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]

        # Mark older unconsumed OTPs as consumed
        EmailOTP.objects.filter(email__iexact=email, is_consumed=False).update(
            is_consumed=True
        )

        code = f"{secrets.randbelow(900000) + 100000}"
        expiry_minutes = getattr(settings, "OTP_EXPIRY_MINUTES", 10)
        EmailOTP.objects.create(
            email=email,
            code=code,
            expires_at=timezone.now() + timedelta(minutes=expiry_minutes),
        )

        try:
            send_mail(
                subject="MedDisclose UP — Your Pharmacy Registration OTP",
                message=(
                    f"Your 6-digit verification OTP for MedDisclose UP pharmacy registration is: {code}\n\n"
                    f"This OTP is valid for {expiry_minutes} minutes."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[email],
                fail_silently=False,
            )
        except Exception as exc:
            return Response(
                {"detail": f"Failed to send OTP email via SMTP: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        payload = {
            "detail": f"Verification OTP sent to {email}.",
            "expires_in_seconds": expiry_minutes * 60,
        }
        if settings.DEBUG and settings.EMAIL_BACKEND.endswith("console.EmailBackend"):
            payload["dev_otp"] = code

        return Response(payload, status=status.HTTP_200_OK)


class VerifyEmailOTPView(APIView):
    """POST /api/auth/verify-email-otp/ — Verify 6-digit email OTP before submitting registration."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VerifyEmailOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        otp = serializer.validated_data["otp"]

        record = EmailOTP.objects.filter(
            email__iexact=email, is_consumed=False
        ).first()
        if not record:
            return Response(
                {"detail": "No active OTP found for this email. Please request a new OTP."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if record.is_expired:
            return Response(
                {"detail": "OTP has expired. Please request a new OTP."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if record.attempts >= 5:
            return Response(
                {"detail": "Too many failed attempts. Please request a new OTP."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if record.code != otp:
            record.attempts += 1
            record.save(update_fields=["attempts"])
            return Response(
                {"detail": "Invalid OTP code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        record.is_verified = True
        record.save(update_fields=["is_verified"])
        return Response(
            {"detail": "Email verified successfully.", "verified": True},
            status=status.HTTP_200_OK,
        )


class RegisterPharmacyView(APIView):
    """POST /api/auth/register-pharmacy/ — Atomic onboarding for User + Pharmacy + Pharmacist."""

    permission_classes = [AllowAny]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        serializer = RegisterPharmacySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, pharmacy = serializer.save()

        welcome_email_sent = False
        try:
            welcome_email_sent = _send_pharmacy_portal_email(pharmacy)
        except Exception:
            welcome_email_sent = False

        tokens = _issue_tokens_for_user(user)
        profile_data = AdminPharmacyProfileSerializer(
            pharmacy, context={"request": request}
        ).data

        return Response(
            {
                **tokens,
                "welcome_email_sent": welcome_email_sent,
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                },
                "pharmacy": profile_data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginPharmacyView(APIView):
    """POST /api/auth/login/ — Login with username, email, or phone + password."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        pharmacy = getattr(user, "pharmacy", None)

        tokens = _issue_tokens_for_user(user)
        pharmacy_payload = (
            AdminPharmacyProfileSerializer(
                pharmacy, context={"request": request}
            ).data
            if pharmacy
            else None
        )

        return Response(
            {
                **tokens,
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                },
                "pharmacy": pharmacy_payload,
            },
            status=status.HTTP_200_OK,
        )


# ---------------------------------------------------------------------------
# C. Protected Pharmacy Admin Endpoints (Strict Tenant Isolation)
# ---------------------------------------------------------------------------


class AdminPharmacyProfileView(APIView):
    """GET / PUT / PATCH /api/admin/pharmacy/profile/ — Manage own store & active pharmacist."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        pharmacy = request.user.pharmacy
        serializer = AdminPharmacyProfileSerializer(
            pharmacy, context={"request": request}
        )
        return Response(serializer.data)

    def put(self, request):
        return self._update(request, partial=False)

    def patch(self, request):
        return self._update(request, partial=True)

    def _update(self, request, partial: bool):
        pharmacy = request.user.pharmacy
        serializer = AdminPharmacyProfileSerializer(
            pharmacy,
            data=request.data,
            partial=partial,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class AdminMedicineListCreateView(generics.ListCreateAPIView):
    """GET / POST /api/admin/medicines/ — Tenant-scoped medicine catalog & creation."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = MedicineStockSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["brand_name", "generic_drug_name", "manufacturer_name"]
    ordering_fields = ["brand_name", "ptr_price", "ptc_price", "updated_at"]
    ordering = ["-updated_at"]

    def get_queryset(self):
        return MedicineStock.objects.filter(pharmacy=self.request.user.pharmacy)

    def perform_create(self, serializer):
        pharmacy = self.request.user.pharmacy
        with transaction.atomic():
            medicine = serializer.save(pharmacy=pharmacy)
            pharmacy.last_stock_updated_at = timezone.now()
            pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.MANUAL,
                records_processed=1,
                remarks=f"Added {medicine.brand_name}",
            )


class AdminMedicineDetailView(generics.RetrieveUpdateDestroyAPIView):
    """GET / PATCH / PUT / DELETE /api/admin/medicines/<id>/ — Tenant-scoped item update/delete."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = MedicineStockSerializer

    def get_queryset(self):
        return MedicineStock.objects.filter(pharmacy=self.request.user.pharmacy)

    def perform_update(self, serializer):
        pharmacy = self.request.user.pharmacy
        with transaction.atomic():
            medicine = serializer.save()
            pharmacy.last_stock_updated_at = timezone.now()
            pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.MANUAL,
                records_processed=1,
                remarks=f"Updated {medicine.brand_name}",
            )

    def perform_destroy(self, instance):
        pharmacy = self.request.user.pharmacy
        brand = instance.brand_name
        with transaction.atomic():
            instance.delete()
            pharmacy.last_stock_updated_at = timezone.now()
            pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
            StockUpdateLog.objects.create(
                pharmacy=pharmacy,
                update_type=StockUpdateLog.UpdateType.MANUAL,
                records_processed=1,
                remarks=f"Deleted {brand}",
            )


class AdminMedicineBulkUploadView(APIView):
    """POST /api/admin/medicines/bulk-upload/ — Parse .csv / .xlsx / .xls and upsert stock."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    parser_classes = [MultiPartParser, FormParser]

    REQUIRED_COLUMNS = {
        "manufacturer_name",
        "brand_name",
        "generic_drug_name",
        "ptr_price",
        "ptc_price",
    }

    def post(self, request):
        upload_file = request.FILES.get("file")
        if not upload_file:
            return Response(
                {"detail": "Please attach a .csv, .xlsx, or .xls file under key 'file'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        filename = upload_file.name.lower()
        try:
            if filename.endswith(".csv"):
                df = pd.read_csv(upload_file)
            elif filename.endswith(".xlsx") or filename.endswith(".xls"):
                df = pd.read_excel(upload_file)
            else:
                return Response(
                    {"detail": "Unsupported file type. Upload .csv, .xlsx, or .xls."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        except Exception as exc:
            return Response(
                {"detail": f"Unable to parse spreadsheet: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if df.empty:
            return Response(
                {"detail": "The uploaded file contains no rows."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        df.columns = [_normalize_header(c) for c in df.columns]
        missing = self.REQUIRED_COLUMNS - set(df.columns)
        if missing:
            return Response(
                {
                    "detail": (
                        "Missing required columns: "
                        + ", ".join(sorted(missing))
                        + ". Expected Manufacturer Name, Brand Name, Generic Drug Name, PTR, PTC."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        pharmacy = request.user.pharmacy
        created_count = 0
        updated_count = 0
        errors = []

        with transaction.atomic():
            for idx, row in df.iterrows():
                row_num = int(idx) + 2  # Account for 1-based Excel header row
                manufacturer_name = str(row.get("manufacturer_name") or "").strip()
                brand_name = str(row.get("brand_name") or "").strip()
                generic_drug_name = str(row.get("generic_drug_name") or "").strip()

                if (
                    not manufacturer_name
                    or manufacturer_name.lower() == "nan"
                    or not brand_name
                    or brand_name.lower() == "nan"
                    or not generic_drug_name
                    or generic_drug_name.lower() == "nan"
                ):
                    errors.append(
                        f"Row {row_num}: Manufacturer, Brand, and Generic Drug Name are required."
                    )
                    continue

                try:
                    ptr_price = _parse_decimal(row.get("ptr_price"))
                    ptc_price = _parse_decimal(row.get("ptc_price"))
                except (InvalidOperation, ValueError):
                    errors.append(
                        f"Row {row_num} ({brand_name}): Invalid PTR or PTC numeric price."
                    )
                    continue

                raw_cat = str(row.get("category") or "").strip()
                category = (
                    raw_cat
                    if raw_cat and raw_cat.lower() != "nan"
                    else "All Medicines"
                )
                in_stock = _parse_in_stock(row.get("in_stock"))

                _, created = MedicineStock.objects.update_or_create(
                    pharmacy=pharmacy,
                    brand_name=brand_name,
                    manufacturer_name=manufacturer_name,
                    defaults={
                        "generic_drug_name": generic_drug_name,
                        "ptr_price": ptr_price,
                        "ptc_price": ptc_price,
                        "category": category,
                        "in_stock": in_stock,
                    },
                )
                if created:
                    created_count += 1
                else:
                    updated_count += 1

            total_processed = created_count + updated_count
            if total_processed > 0:
                pharmacy.last_stock_updated_at = timezone.now()
                pharmacy.save(update_fields=["last_stock_updated_at", "updated_at"])
                StockUpdateLog.objects.create(
                    pharmacy=pharmacy,
                    update_type=StockUpdateLog.UpdateType.CSV_EXCEL_UPLOAD,
                    records_processed=total_processed,
                    remarks=f"File: {upload_file.name} (Created: {created_count}, Updated: {updated_count})",
                )

        return Response(
            {
                "created_count": created_count,
                "updated_count": updated_count,
                "records_processed": created_count + updated_count,
                "errors": errors,
                "last_stock_updated_at": pharmacy.last_stock_updated_at,
            },
            status=status.HTTP_200_OK,
        )


class AdminMedicineSampleTemplateView(APIView):
    """GET /api/admin/medicines/sample-template/ — Download sample .csv or .xlsx (?export=xlsx)."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    HEADERS = [
        "Manufacturer Name",
        "Brand Name",
        "Generic Drug Name",
        "PTR",
        "PTC",
        "Category",
        "In Stock",
    ]
    SAMPLE_ROWS = [
        [
            "GlaxoSmithKline Pharmaceuticals Ltd.",
            "Augmentin 625 Duo Tablet (10s)",
            "Amoxycillin 500mg + Clavulanic Acid 125mg",
            162.40,
            201.71,
            "Antibiotics & IV",
            "Available",
        ],
        [
            "Micro Labs Ltd.",
            "Dolo 650 Tablet (15s)",
            "Paracetamol IP 650mg",
            26.80,
            33.76,
            "Fever & Pain",
            "Available",
        ],
        [
            "Alkem Laboratories Ltd.",
            "Pan-D Capsule PR (15s)",
            "Pantoprazole 40mg + Domperidone 30mg SR",
            158.00,
            199.00,
            "Gastro & Acidity",
            "Out of Stock",
        ],
    ]

    def get(self, request):
        export_type = (
            request.query_params.get("export")
            or request.query_params.get("file_format")
            or "csv"
        ).lower()

        if export_type == "xlsx":
            wb = Workbook()
            ws = wb.active
            ws.title = "Weekly Stock Template"
            ws.append(self.HEADERS)
            for row in self.SAMPLE_ROWS:
                ws.append(row)
            output = BytesIO()
            wb.save(output)
            output.seek(0)

            response = HttpResponse(
                output.getvalue(),
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            response["Content-Disposition"] = (
                'attachment; filename="meddisclose_stock_template.xlsx"'
            )
            return response

        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = (
            'attachment; filename="meddisclose_stock_template.csv"'
        )
        writer = csv.writer(response)
        writer.writerow(self.HEADERS)
        for row in self.SAMPLE_ROWS:
            writer.writerow(row)
        return response


class AdminStockUpdateLogListView(generics.ListAPIView):
    """GET /api/admin/stock-logs/ — Compliance audit trail for own pharmacy."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]
    serializer_class = StockUpdateLogSerializer

    def get_queryset(self):
        return StockUpdateLog.objects.filter(pharmacy=self.request.user.pharmacy)


class AdminRegenerateQRView(APIView):
    """POST /api/admin/pharmacy/regenerate-qr/ — Regenerate Counter QR PNG for own store."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def post(self, request):
        pharmacy = request.user.pharmacy
        pharmacy._generate_qr_code_image()
        pharmacy.save(update_fields=["qr_code", "updated_at"])
        serializer = AdminPharmacyProfileSerializer(
            pharmacy, context={"request": request}
        )
        return Response(serializer.data, status=status.HTTP_200_OK)


class AdminSendPortalEmailView(APIView):
    """POST /api/admin/pharmacy/send-portal-email/ — Email QR PNG + Backpanel & Public links."""

    permission_classes = [IsAuthenticated, IsPharmacyOwner]

    def post(self, request):
        pharmacy = request.user.pharmacy
        target_email = (request.data.get("email") or pharmacy.email or request.user.email or "").strip()
        if not target_email:
            return Response(
                {"detail": "No registered email found for this pharmacy."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not pharmacy.qr_code:
            pharmacy._generate_qr_code_image()
            pharmacy.save(update_fields=["qr_code", "updated_at"])

        try:
            _send_pharmacy_portal_email(pharmacy, recipient_email=target_email)
        except Exception as exc:
            return Response(
                {"detail": f"SMTP email delivery failed: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response(
            {
                "detail": f"Backpanel link and Counter QR Code sent to {target_email}.",
                "sent_to": target_email,
            },
            status=status.HTTP_200_OK,
        )
