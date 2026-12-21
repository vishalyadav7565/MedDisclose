import calendar
import csv
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from io import BytesIO
import os
import re
import secrets

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.db.models import Count, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.html import escape
from openpyxl import Workbook
import pandas as pd
from rest_framework import filters, generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .ai_assistant import generate_ai_conversation_reply
from .models import (
    EmailOTP,
    MedicineStock,
    Pharmacy,
    PlatformSettings,
    RegistrationPopupConfig,
    StockUpdateLog,
    SupportRequest,
)
from .permissions import IsPharmacyOwner, IsPlatformAdmin
from .serializers import (
    AdminPharmacyProfileSerializer,
    LoginSerializer,
    MedicineStockSerializer,
    PharmacyDirectorySerializer,
    PharmacyPublicDetailSerializer,
    PlatformPharmacySerializer,
    PlatformBroadcastEmailSerializer,
    PlatformPricingSerializer,
    PlatformStockLogSerializer,
    PublicAIChatSerializer,
    RegisterPharmacySerializer,
    RegistrationPopupSerializer,
    SendEmailOTPSerializer,
    StockUpdateLogSerializer,
    SupportRequestSerializer,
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
    "batch": "batch_number",
    "batchno": "batch_number",
    "batchnumber": "batch_number",
    "lot": "batch_number",
    "lotno": "batch_number",
    "expiry": "expiry_date",
    "expirydate": "expiry_date",
    "exp": "expiry_date",
    "expdate": "expiry_date",
    "bestbefore": "expiry_date",
    "ptr": "ptr_price",
    "ptrprice": "ptr_price",
    "pricetoretail": "ptr_price",
    "ptc": "ptc_price",
    "ptcprice": "ptc_price",
    "pricetoconsumer": "ptc_price",
    "mrp": "mrp_price",
    "mrpprice": "mrp_price",
    "maximumretailprice": "mrp_price",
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


def _parse_expiry_date(raw_val):
    if raw_val is None or pd.isna(raw_val):
        return None
    if isinstance(raw_val, datetime):
        return raw_val.date()
    if isinstance(raw_val, date):
        return raw_val
    text = str(raw_val).strip()
    if not text or text.lower() in ("nan", "nat", "none", "null"):
        return None

    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y", "%d-%m-%y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue

    for month_fmt in ("%Y-%m", "%m/%Y", "%m-%Y", "%b %Y", "%B %Y", "%b-%Y"):
        try:
            dt = datetime.strptime(text, month_fmt)
            last_day = calendar.monthrange(dt.year, dt.month)[1]
            return date(dt.year, dt.month, last_day)
        except ValueError:
            continue

    raise ValueError(f"Invalid expiry date '{text}'. Use YYYY-MM-DD or DD/MM/YYYY.")


def _issue_tokens_for_user(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {
        "refresh": str(refresh),
        "access": str(refresh.access_token),
    }


def _get_support_contact():
    settings_obj = PlatformSettings.get_solo()
    support_email = (settings_obj.support_email or "support@reconmart.com").strip()
    if support_email == "support@reconmart.in":
        support_email = "support@reconmart.com"
    support_phone = (settings_obj.support_phone or "").strip()
    support_whatsapp = (settings_obj.support_whatsapp or "").strip()
    return support_email, support_phone, support_whatsapp


def _support_contact_footer():
    support_email, support_phone, _ = _get_support_contact()
    phone_text = f" | Phone: {support_phone}" if support_phone else ""
    text_footer = f"\nNeed help? Contact ReconMart Support: {support_email}{phone_text}"
    phone_html = f" • Phone: <strong>{escape(support_phone)}</strong>" if support_phone else ""
    html_footer = (
        f"<p style='font-size:12px;color:#475569;margin-top:16px;border-top:1px solid #e2e8f0;padding-top:12px'>"
        f"Need help? Contact ReconMart Support: "
        f"<a href='mailto:{escape(support_email)}' style='color:#047857;font-weight:700'>{escape(support_email)}</a>"
        f"{phone_html}</p>"
    )
    return support_email, text_footer, html_footer


def _send_pharmacy_portal_email(
    pharmacy: Pharmacy, recipient_email: str = "", request=None
) -> bool:
    target_email = (recipient_email or pharmacy.email or pharmacy.owner.email or "").strip()
    if not target_email:
        return False

    explicit_frontend = os.getenv("FRONTEND_URL", "").strip()
    if explicit_frontend:
        frontend_base = explicit_frontend.rstrip("/")
    elif request is not None and request.get_host() not in ("testserver",):
        frontend_base = request.build_absolute_uri("/").rstrip("/")
    else:
        frontend_base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    public_url = f"{frontend_base}/{pharmacy.slug}/home"
    backpanel_url = f"{frontend_base}/admin"
    login_url = f"{frontend_base}/login"
    standee_url = f"{frontend_base}/admin/standee"

    subject = f"ReconMart — {pharmacy.name} Portal, QR Code & Backpanel Link"
    hospital_line = (
        f"- Hospital Name: {pharmacy.hospital_name}\n"
        if pharmacy.hospital_name
        else ""
    )
    hospital_html = (
        f" | Hospital: <strong>{pharmacy.hospital_name}</strong>"
        if pharmacy.hospital_name
        else ""
    )
    second_license_line = (
        f"- Second Drug License No.: {pharmacy.second_license_no}\n"
        if pharmacy.second_license_no
        else ""
    )
    second_license_html = (
        f" | Second License: <strong>{pharmacy.second_license_no}</strong>"
        if pharmacy.second_license_no
        else ""
    )
    support_email, support_text_footer, support_html_footer = _support_contact_footer()
    text_body = (
        f"Namaste {pharmacy.license_holder_name},\n\n"
        f"Your pharmacy '{pharmacy.name}' is now live on ReconMart (UPFSDA Order 01/10/2026).\n\n"
        f"1. Owner Backpanel Link (Update Profile, Upload Weekly Stock & Print QR):\n"
        f"   {backpanel_url}\n"
        f"   Login Page: {login_url}\n\n"
        f"2. Counter QR Standee & Printable Poster:\n"
        f"   {standee_url}\n\n"
        f"3. Public Customer QR Disclosure URL:\n"
        f"   {public_url}\n\n"
        f"Store Details:\n"
        f"{hospital_line}"
        f"- Drug License No.: {pharmacy.license_no}\n"
        f"{second_license_line}"
        f"- Store Slug: {pharmacy.slug}\n"
        f"- Location: {pharmacy.district}, {pharmacy.state} {pharmacy.pincode}\n\n"
        f"Your generated Counter QR Code PNG is attached to this email.\n"
        f"{support_text_footer}\n"
    )
    html_body = (
        f"<div style='font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a'>"
        f"<h2 style='color:#047857'>Welcome to ReconMart — {pharmacy.name}</h2>"
        f"<p>Your UPFSDA Public Self-Disclosure Portal and Counter QR Code are active.</p>"
        f"<div style='background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;margin:16px 0'>"
        f"<p style='margin:0 0 8px'><strong>Owner Backpanel Link:</strong> <a href='{backpanel_url}'>{backpanel_url}</a></p>"
        f"<p style='margin:0 0 8px'><strong>Login Page:</strong> <a href='{login_url}'>{login_url}</a></p>"
        f"<p style='margin:0 0 8px'><strong>Printable QR Standee:</strong> <a href='{standee_url}'>{standee_url}</a></p>"
        f"<p style='margin:0'><strong>Public QR Store URL:</strong> <a href='{public_url}'>{public_url}</a></p>"
        f"</div>"
        f"<p style='font-size:13px;color:#475569'>License: <strong>{pharmacy.license_no}</strong>{second_license_html}{hospital_html} | Store Slug: <strong>{pharmacy.slug}</strong></p>"
        f"<p style='font-size:13px;color:#475569'>Your printable Counter QR Code PNG is attached to this email.</p>"
        f"{support_html_footer}"
        f"</div>"
    )

    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[target_email],
        reply_to=[support_email],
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
    search_fields = [
        "name",
        "hospital_name",
        "district",
        "license_no",
        "second_license_no",
        "slug",
        "address",
    ]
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


def _blocked_store_response(pharmacy: Pharmacy) -> Response:
    support_email, support_phone, support_whatsapp = _get_support_contact()
    resp = Response(
        {
            "detail": (
                "This store has been blocked by ReconMart Admin. "
                "Its QR code and public disclosures are currently disabled."
            ),
            "code": "STORE_BLOCKED",
            "blocked": True,
            "store_name": pharmacy.name,
            "slug": pharmacy.slug,
            "block_reason": pharmacy.block_reason or "",
            "blocked_at": pharmacy.blocked_at,
            "support_email": support_email,
            "support_phone": support_phone,
            "support_whatsapp": support_whatsapp,
        },
        status=status.HTTP_403_FORBIDDEN,
    )
    resp["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return resp


class PublicStoreDetailView(APIView):
    """GET /api/public/store/<slug>/ — Full UPFSDA disclosure payload for QR scan."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        pharmacy = get_object_or_404(
            Pharmacy.objects.prefetch_related("pharmacists"),
            slug__iexact=slug.strip(),
        )
        if not pharmacy.is_active:
            return _blocked_store_response(pharmacy)
        serializer = PharmacyPublicDetailSerializer(
            pharmacy, context={"request": request}
        )
        resp = Response(serializer.data)
        resp["Cache-Control"] = "no-store, no-cache, must-revalidate"
        return resp


def _filter_store_medicines(pharmacy: Pharmacy, query_params):
    """Apply public medicine ledger search/category/manufacturer/stock filters."""
    qs = MedicineStock.objects.filter(pharmacy=pharmacy)
    search = (query_params.get("search") or "").strip()
    manufacturer = (query_params.get("manufacturer") or "").strip()
    category = (query_params.get("category") or "").strip()
    in_stock = (query_params.get("in_stock") or "").strip().lower()

    if search:
        qs = qs.filter(
            Q(brand_name__icontains=search)
            | Q(generic_drug_name__icontains=search)
            | Q(manufacturer_name__icontains=search)
            | Q(batch_number__icontains=search)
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


class PublicStoreMedicinesView(generics.ListAPIView):
    """GET /api/public/store/<slug>/medicines/ — Paginated & searchable medicine list."""

    permission_classes = [AllowAny]
    serializer_class = MedicineStockSerializer
    filter_backends = [filters.OrderingFilter]
    ordering_fields = [
        "brand_name",
        "manufacturer_name",
        "expiry_date",
        "ptr_price",
        "ptc_price",
        "mrp_price",
        "updated_at",
    ]
    ordering = ["brand_name"]

    def _get_store(self):
        if not hasattr(self, "_cached_store"):
            slug = self.kwargs["slug"].strip()
            self._cached_store = get_object_or_404(Pharmacy, slug__iexact=slug)
        return self._cached_store

    def list(self, request, *args, **kwargs):
        pharmacy = self._get_store()
        if not pharmacy.is_active:
            return _blocked_store_response(pharmacy)
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        pharmacy = self._get_store()
        if not pharmacy.is_active:
            return MedicineStock.objects.none()
        return _filter_store_medicines(pharmacy, self.request.query_params)


class PublicStoreMedicinesExportView(APIView):
    """GET /api/public/store/<slug>/medicines/export/?export=csv|xlsx — Download store stock ledger."""

    permission_classes = [AllowAny]

    HEADERS = [
        "S.No.",
        "Brand Name",
        "Company / Manufacturer",
        "Generic / Salt",
        "Batch No.",
        "Expiry Date",
        "MRP (INR)",
        "PTR (INR)",
        "PTC (INR)",
        "Category",
        "Stock Status",
    ]

    ALLOWED_ORDERING = {
        "brand_name",
        "-brand_name",
        "manufacturer_name",
        "-manufacturer_name",
        "generic_drug_name",
        "-generic_drug_name",
        "batch_number",
        "-batch_number",
        "expiry_date",
        "-expiry_date",
        "ptr_price",
        "-ptr_price",
        "ptc_price",
        "-ptc_price",
        "mrp_price",
        "-mrp_price",
    }

    def get(self, request, slug):
        pharmacy = get_object_or_404(Pharmacy, slug__iexact=slug.strip())
        if not pharmacy.is_active:
            return _blocked_store_response(pharmacy)

        qs = _filter_store_medicines(pharmacy, request.query_params)
        ordering = (request.query_params.get("ordering") or "brand_name").strip()
        qs = qs.order_by(ordering if ordering in self.ALLOWED_ORDERING else "brand_name")

        export_type = (
            request.query_params.get("export")
            or request.query_params.get("file_format")
            or "csv"
        ).strip().lower()

        rows = []
        for idx, med in enumerate(qs, start=1):
            rows.append(
                [
                    idx,
                    med.brand_name,
                    med.manufacturer_name,
                    med.generic_drug_name,
                    med.batch_number or "",
                    med.expiry_date.strftime("%m/%y") if med.expiry_date else "",
                    float(med.mrp_price) if med.mrp_price is not None else "",
                    float(med.ptr_price),
                    float(med.ptc_price),
                    med.category or "",
                    "Available" if med.in_stock else "Out of Stock",
                ]
            )

        safe_slug = re.sub(r"[^A-Za-z0-9_-]", "", pharmacy.slug) or "store"

        if export_type == "xlsx":
            wb = Workbook()
            ws = wb.active
            ws.title = "Medicine Stock Ledger"
            ws.append(self.HEADERS)
            for row in rows:
                ws.append(row)
            output = BytesIO()
            wb.save(output)
            output.seek(0)

            response = HttpResponse(
                output.getvalue(),
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            response["Content-Disposition"] = (
                f'attachment; filename="{safe_slug}_medicine_stock.xlsx"'
            )
            return response

        response = HttpResponse(content_type="text/csv; charset=utf-8-sig")
        response["Content-Disposition"] = (
            f'attachment; filename="{safe_slug}_medicine_stock.csv"'
        )
        writer = csv.writer(response)
        writer.writerow(self.HEADERS)
        for row in rows:
            writer.writerow(row)
        return response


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

        EmailOTP.objects.filter(email__iexact=email, is_consumed=False).update(
            is_consumed=True
        )

        code = f"{secrets.randbelow(900000) + 100000}"
        expiry_minutes = int(getattr(settings, "OTP_EXPIRY_MINUTES", 10))
        EmailOTP.objects.create(
            email=email,
            code=code,
            expires_at=timezone.now() + timedelta(minutes=expiry_minutes),
        )

        support_email, support_text_footer, support_html_footer = _support_contact_footer()
        subject = "ReconMart — Your Pharmacy Registration Verification OTP"
        text_body = (
            f"Namaste,\n\n"
            f"Your 6-digit verification OTP for ReconMart pharmacy registration is: {code}\n\n"
            f"This OTP is valid for {expiry_minutes} minutes.\n"
            f"If you did not request this code, you can ignore this email.\n"
            f"{support_text_footer}\n"
        )
        html_body = (
            f"<div style='font-family:Arial,sans-serif;max-width:540px;margin:0 auto;color:#0f172a'>"
            f"<h2 style='color:#047857;margin-bottom:8px'>ReconMart Email Verification</h2>"
            f"<p style='font-size:14px;color:#334155'>Use the 6-digit OTP below to verify your pharmacy registration email:</p>"
            f"<div style='background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:18px;text-align:center;margin:18px 0'>"
            f"<span style='font-family:monospace;font-size:28px;font-weight:800;letter-spacing:6px;color:#065f46'>{code}</span>"
            f"</div>"
            f"<p style='font-size:12px;color:#64748b'>Valid for {expiry_minutes} minutes. Do not share this code with anyone.</p>"
            f"{support_html_footer}"
            f"</div>"
        )

        try:
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=[email],
                reply_to=[support_email],
            )
            msg.attach_alternative(html_body, "text/html")
            msg.send(fail_silently=False)
        except Exception as exc:
            return Response(
                {"detail": f"Failed to send OTP email: {exc}"},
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
            welcome_email_sent = _send_pharmacy_portal_email(pharmacy, request=request)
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
                    "is_staff": user.is_staff,
                    "is_superuser": user.is_superuser,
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
                    "is_staff": user.is_staff,
                    "is_superuser": user.is_superuser,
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
    search_fields = ["brand_name", "generic_drug_name", "manufacturer_name", "batch_number"]
    ordering_fields = ["brand_name", "expiry_date", "ptr_price", "ptc_price", "mrp_price", "updated_at"]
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
        has_batch_col = "batch_number" in df.columns
        has_expiry_col = "expiry_date" in df.columns
        has_mrp_col = "mrp_price" in df.columns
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

                defaults = {
                    "generic_drug_name": generic_drug_name,
                    "ptr_price": ptr_price,
                    "ptc_price": ptc_price,
                    "category": category,
                    "in_stock": in_stock,
                }

                if has_batch_col:
                    raw_batch = row.get("batch_number")
                    batch_str = "" if raw_batch is None or pd.isna(raw_batch) else str(raw_batch).strip()
                    if batch_str.lower() in ("nan", "none", "null"):
                        batch_str = ""
                    defaults["batch_number"] = batch_str[:80]

                if has_expiry_col:
                    try:
                        defaults["expiry_date"] = _parse_expiry_date(row.get("expiry_date"))
                    except ValueError as exc:
                        errors.append(f"Row {row_num} ({brand_name}): {exc}")
                        continue

                if has_mrp_col:
                    raw_mrp = row.get("mrp_price")
                    mrp_text = "" if raw_mrp is None or pd.isna(raw_mrp) else str(raw_mrp).strip()
                    if not mrp_text or mrp_text.lower() in ("nan", "none", "null"):
                        defaults["mrp_price"] = None
                    else:
                        try:
                            defaults["mrp_price"] = _parse_decimal(raw_mrp)
                        except (InvalidOperation, ValueError):
                            errors.append(
                                f"Row {row_num} ({brand_name}): Invalid MRP numeric price."
                            )
                            continue

                _, created = MedicineStock.objects.update_or_create(
                    pharmacy=pharmacy,
                    brand_name=brand_name,
                    manufacturer_name=manufacturer_name,
                    defaults=defaults,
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
        "Batch Number",
        "Expiry Date",
        "PTR",
        "PTC",
        "MRP",
        "Category",
        "In Stock",
    ]
    SAMPLE_ROWS = [
        [
            "GlaxoSmithKline Pharmaceuticals Ltd.",
            "Augmentin 625 Duo Tablet (10s)",
            "Amoxycillin 500mg + Clavulanic Acid 125mg",
            "AUG2604A",
            "2028-03-31",
            162.40,
            201.71,
            223.00,
            "Antibiotics & IV",
            "Available",
        ],
        [
            "Micro Labs Ltd.",
            "Dolo 650 Tablet (15s)",
            "Paracetamol IP 650mg",
            "DOL2611B",
            "2028-09-30",
            26.80,
            33.76,
            35.00,
            "Fever & Pain",
            "Available",
        ],
        [
            "Alkem Laboratories Ltd.",
            "Pan-D Capsule PR (15s)",
            "Pantoprazole 40mg + Domperidone 30mg SR",
            "PND2602C",
            "2027-11-30",
            158.00,
            199.00,
            210.00,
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
                'attachment; filename="reconmart_stock_template.xlsx"'
            )
            return response

        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = (
            'attachment; filename="reconmart_stock_template.csv"'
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
            _send_pharmacy_portal_email(
                pharmacy, recipient_email=target_email, request=request
            )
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


# ---------------------------------------------------------------------------
# D. MedDisclose Platform Super-Admin Endpoints (Staff / Superuser Only)
# ---------------------------------------------------------------------------


class PlatformOverviewView(APIView):
    """GET /api/platform/overview/ — Platform-wide KPIs & recent audit logs."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def get(self, request):
        cutoff = timezone.now() - timedelta(days=7)
        pharmacies_qs = Pharmacy.objects.all()

        total_pharmacies = pharmacies_qs.count()
        active_pharmacies = pharmacies_qs.filter(is_active=True).count()
        inactive_pharmacies = total_pharmacies - active_pharmacies
        retail_count = pharmacies_qs.filter(
            pharmacy_type=Pharmacy.PharmacyType.RETAIL
        ).count()
        hospital_count = pharmacies_qs.filter(
            pharmacy_type=Pharmacy.PharmacyType.HOSPITAL
        ).count()
        weekly_compliant_count = pharmacies_qs.filter(
            last_stock_updated_at__gte=cutoff
        ).count()
        overdue_count = total_pharmacies - weekly_compliant_count

        total_medicines = MedicineStock.objects.count()
        in_stock_medicines = MedicineStock.objects.filter(in_stock=True).count()
        out_of_stock_medicines = total_medicines - in_stock_medicines

        plan_breakdown = {
            "TRIAL": pharmacies_qs.filter(plan_type=Pharmacy.PlanType.TRIAL).count(),
            "RETAIL_ANNUAL": pharmacies_qs.filter(
                plan_type=Pharmacy.PlanType.RETAIL_ANNUAL
            ).count(),
            "HOSPITAL_ANNUAL": pharmacies_qs.filter(
                plan_type=Pharmacy.PlanType.HOSPITAL_ANNUAL
            ).count(),
        }

        recent_logs = StockUpdateLog.objects.select_related("pharmacy").order_by(
            "-created_at"
        )[:25]
        pricing = PlatformSettings.get_solo()
        popup = RegistrationPopupConfig.get_solo()
        open_support_requests = SupportRequest.objects.filter(
            status=SupportRequest.Status.OPEN
        ).count()

        return Response(
            {
                "total_pharmacies": total_pharmacies,
                "active_pharmacies": active_pharmacies,
                "inactive_pharmacies": inactive_pharmacies,
                "retail_count": retail_count,
                "hospital_count": hospital_count,
                "weekly_compliant_count": weekly_compliant_count,
                "overdue_count": overdue_count,
                "total_medicines": total_medicines,
                "in_stock_medicines": in_stock_medicines,
                "out_of_stock_medicines": out_of_stock_medicines,
                "open_support_requests": open_support_requests,
                "plan_breakdown": plan_breakdown,
                "pricing": PlatformPricingSerializer(pricing).data,
                "popup": RegistrationPopupSerializer(popup).data,
                "recent_logs": PlatformStockLogSerializer(recent_logs, many=True).data,
            }
        )


class PlatformPharmacyListView(generics.ListAPIView):
    """GET /api/platform/pharmacies/ — List, search, and filter all registered stores."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = PlatformPharmacySerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = [
        "name",
        "hospital_name",
        "slug",
        "district",
        "state",
        "pincode",
        "license_no",
        "second_license_no",
        "license_holder_name",
        "phone",
        "email",
        "owner__email",
        "owner__username",
    ]
    ordering_fields = [
        "created_at",
        "name",
        "district",
        "last_stock_updated_at",
        "is_active",
        "plan_type",
    ]
    ordering = ["-created_at"]

    def get_queryset(self):
        qs = (
            Pharmacy.objects.select_related("owner")
            .prefetch_related("pharmacists")
            .annotate(
                annotated_medicines_count=Count("medicines", distinct=True),
                annotated_in_stock_count=Count(
                    "medicines", filter=Q(medicines__in_stock=True), distinct=True
                ),
            )
        )

        is_active = (self.request.query_params.get("is_active") or "").strip().lower()
        pharmacy_type = (self.request.query_params.get("pharmacy_type") or "").strip().upper()
        plan_type = (self.request.query_params.get("plan_type") or "").strip().upper()
        compliance = (self.request.query_params.get("compliance") or "").strip().lower()

        if is_active in ("true", "1"):
            qs = qs.filter(is_active=True)
        elif is_active in ("false", "0"):
            qs = qs.filter(is_active=False)

        if pharmacy_type in (Pharmacy.PharmacyType.RETAIL, Pharmacy.PharmacyType.HOSPITAL):
            qs = qs.filter(pharmacy_type=pharmacy_type)

        if plan_type in (
            Pharmacy.PlanType.TRIAL,
            Pharmacy.PlanType.RETAIL_ANNUAL,
            Pharmacy.PlanType.HOSPITAL_ANNUAL,
        ):
            qs = qs.filter(plan_type=plan_type)

        cutoff = timezone.now() - timedelta(days=7)
        if compliance == "compliant":
            qs = qs.filter(last_stock_updated_at__gte=cutoff)
        elif compliance == "overdue":
            qs = qs.filter(
                Q(last_stock_updated_at__isnull=True)
                | Q(last_stock_updated_at__lt=cutoff)
            )

        return qs


class PlatformPharmacyDetailView(APIView):
    """GET / PATCH / DELETE /api/platform/pharmacies/<id>/ — Inspect, update, or remove a store."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def _get_pharmacy(self, pk):
        return get_object_or_404(
            Pharmacy.objects.select_related("owner").prefetch_related("pharmacists"),
            pk=pk,
        )

    def get(self, request, pk):
        pharmacy = self._get_pharmacy(pk)
        medicines = pharmacy.medicines.all()[:2000]
        logs = pharmacy.update_logs.all()[:30]
        return Response(
            {
                "pharmacy": PlatformPharmacySerializer(
                    pharmacy, context={"request": request}
                ).data,
                "medicines": MedicineStockSerializer(medicines, many=True).data,
                "logs": StockUpdateLogSerializer(logs, many=True).data,
            }
        )

    def patch(self, request, pk):
        pharmacy = self._get_pharmacy(pk)
        serializer = PlatformPharmacySerializer(
            pharmacy,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        pharmacy = self._get_pharmacy(pk)
        owner = pharmacy.owner
        with transaction.atomic():
            if owner and not owner.is_staff and not owner.is_superuser:
                owner.delete()
            else:
                pharmacy.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlatformPharmacyRegenerateQRView(APIView):
    """POST /api/platform/pharmacies/<id>/regenerate-qr/ — Regenerate store QR PNG."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def post(self, request, pk):
        pharmacy = get_object_or_404(Pharmacy, pk=pk)
        pharmacy._generate_qr_code_image()
        pharmacy.save(update_fields=["qr_code", "updated_at"])
        return Response(
            PlatformPharmacySerializer(pharmacy, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class PlatformPharmacySendEmailView(APIView):
    """POST /api/platform/pharmacies/<id>/send-portal-email/ — Send portal & QR email to store owner."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def post(self, request, pk):
        pharmacy = get_object_or_404(
            Pharmacy.objects.select_related("owner"), pk=pk
        )
        target_email = (
            request.data.get("email")
            or pharmacy.email
            or getattr(pharmacy.owner, "email", "")
            or ""
        ).strip()
        if not target_email:
            return Response(
                {"detail": "No registered email found for this pharmacy."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not pharmacy.qr_code:
            pharmacy._generate_qr_code_image()
            pharmacy.save(update_fields=["qr_code", "updated_at"])

        try:
            _send_pharmacy_portal_email(
                pharmacy, recipient_email=target_email, request=request
            )
        except Exception as exc:
            return Response(
                {"detail": f"SMTP email delivery failed: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "detail": f"Portal link and Counter QR sent to {target_email}.",
                "sent_to": target_email,
            },
            status=status.HTTP_200_OK,
        )


class PublicPricingView(APIView):
    """GET /api/public/pricing/ — Public annual plan pricing configured by ReconMart Admin."""

    permission_classes = [AllowAny]

    def get(self, request):
        settings_obj = PlatformSettings.get_solo()
        return Response(PlatformPricingSerializer(settings_obj).data)


class PlatformPricingAdminView(APIView):
    """GET / PATCH /api/platform/pricing/ — Adjust annual plan pricing from ReconMart Admin."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def get(self, request):
        settings_obj = PlatformSettings.get_solo()
        return Response(PlatformPricingSerializer(settings_obj).data)

    def patch(self, request):
        settings_obj = PlatformSettings.get_solo()
        serializer = PlatformPricingSerializer(
            settings_obj,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class PublicPopupView(APIView):
    """GET /api/public/popup/ — Registration offer popup card config for landing visitors."""

    permission_classes = [AllowAny]

    def get(self, request):
        popup_obj = RegistrationPopupConfig.get_solo()
        return Response(RegistrationPopupSerializer(popup_obj).data)


class PublicAIChatView(APIView):
    """POST /api/public/ai-chat/ — Conversational AI support & store inquiry endpoint."""

    permission_classes = [AllowAny]

    def post(self, request):
        settings_obj = PlatformSettings.get_solo()
        if not settings_obj.ai_assistant_enabled:
            return Response(
                {"detail": "AI conversation assistant is currently paused by admin. Please use WhatsApp or Email support."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = PublicAIChatSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = generate_ai_conversation_reply(
            user_message=serializer.validated_data["message"],
            history=serializer.validated_data.get("history") or [],
            store_slug=serializer.validated_data.get("store_slug") or "",
        )
        return Response(payload, status=status.HTTP_200_OK)


class PlatformPopupAdminView(APIView):
    """GET / PATCH /api/platform/popup/ — Manage registration popup offer & style from Admin Panel."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def get(self, request):
        popup_obj = RegistrationPopupConfig.get_solo()
        return Response(RegistrationPopupSerializer(popup_obj).data)

    def patch(self, request):
        popup_obj = RegistrationPopupConfig.get_solo()
        serializer = RegistrationPopupSerializer(
            popup_obj,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class PublicSupportRequestView(APIView):
    """POST /api/public/support-request/ — Submit a support/unblock inquiry from a blocked QR screen."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = SupportRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        slug = (serializer.validated_data.get("store_slug") or "").strip()
        pharmacy = Pharmacy.objects.filter(slug__iexact=slug).first() if slug else None
        store_name = (
            serializer.validated_data.get("store_name")
            or (pharmacy.name if pharmacy else "")
        ).strip()

        ticket = serializer.save(
            pharmacy=pharmacy,
            store_slug=pharmacy.slug if pharmacy else slug,
            store_name=store_name,
            status=SupportRequest.Status.OPEN,
        )

        # Best-effort email notification to ReconMart support inbox
        try:
            support_email, _, _ = _get_support_contact()
            if support_email and (
                getattr(settings, "BREVO_API_KEY", "")
                or getattr(settings, "EMAIL_HOST", "")
            ):
                subject = f"[ReconMart Support #{ticket.id}] Blocked QR Inquiry — {ticket.store_name or ticket.store_slug or 'General'}"
                body = (
                    f"Support Request #{ticket.id}\n"
                    f"Store: {ticket.store_name or '-'} ({ticket.store_slug or '-'})\n"
                    f"From: {ticket.contact_name}\n"
                    f"Phone: {ticket.contact_phone}\n"
                    f"Email: {ticket.contact_email or '-'}\n\n"
                    f"Message:\n{ticket.message}\n"
                )
                EmailMultiAlternatives(
                    subject=subject,
                    body=body,
                    from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@reconmart.in"),
                    to=[support_email],
                ).send(fail_silently=True)
        except Exception:
            pass

        return Response(
            {
                "detail": f"Support request #{ticket.id} sent! ReconMart Support Team will contact you shortly.",
                "ticket": SupportRequestSerializer(ticket).data,
            },
            status=status.HTTP_201_CREATED,
        )


class PlatformSupportRequestListView(generics.ListAPIView):
    """GET /api/platform/support-requests/ — List incoming blocked QR / support inquiries."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = SupportRequestSerializer

    def get_queryset(self):
        qs = SupportRequest.objects.select_related("pharmacy").all()
        status_filter = (self.request.query_params.get("status") or "").strip().upper()
        if status_filter in (SupportRequest.Status.OPEN, SupportRequest.Status.RESOLVED):
            qs = qs.filter(status=status_filter)
        return qs


class PlatformSupportRequestDetailView(APIView):
    """PATCH / DELETE /api/platform/support-requests/<id>/ — Resolve or remove a support inquiry."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def patch(self, request, pk):
        ticket = get_object_or_404(SupportRequest.objects.select_related("pharmacy"), pk=pk)
        next_status = (request.data.get("status") or "").strip().upper()
        if next_status in (SupportRequest.Status.OPEN, SupportRequest.Status.RESOLVED):
            ticket.status = next_status
        if "admin_note" in request.data:
            ticket.admin_note = str(request.data.get("admin_note") or "").strip()[:255]
        ticket.save(update_fields=["status", "admin_note", "updated_at"])
        return Response(SupportRequestSerializer(ticket).data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        ticket = get_object_or_404(SupportRequest, pk=pk)
        ticket.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _resolve_frontend_base(request=None) -> str:
    explicit_frontend = os.getenv("FRONTEND_URL", "").strip()
    if explicit_frontend:
        return explicit_frontend.rstrip("/")
    if request is not None and request.get_host() not in ("testserver",):
        return request.build_absolute_uri("/").rstrip("/")
    return getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")


def _send_custom_store_info_email(
    pharmacy: Pharmacy,
    recipient_email: str,
    subject: str,
    message: str,
    include_store_links: bool = True,
    attach_qr: bool = False,
    request=None,
):
    frontend_base = _resolve_frontend_base(request)
    public_url = f"{frontend_base}/{pharmacy.slug}/home"
    backpanel_url = f"{frontend_base}/admin"
    login_url = f"{frontend_base}/login"
    standee_url = f"{frontend_base}/admin/standee"

    holder_or_store = pharmacy.license_holder_name or pharmacy.name
    status_label = "Active (QR Live)" if pharmacy.is_active else "Blocked (QR Disabled)"
    hospital_line = (
        f"- Hospital Name: {pharmacy.hospital_name}\n" if pharmacy.hospital_name else ""
    )
    second_license_line = (
        f"- Second License No.: {pharmacy.second_license_no}\n"
        if pharmacy.second_license_no
        else ""
    )

    store_text_block = ""
    store_html_block = ""
    if include_store_links:
        store_text_block = (
            f"\n\n--- Your ReconMart Store Details ---\n"
            f"- Store Name: {pharmacy.name}\n"
            f"{hospital_line}"
            f"- Store Code / Slug: {pharmacy.slug}\n"
            f"- Drug License No.: {pharmacy.license_no}\n"
            f"{second_license_line}"
            f"- Portal Status: {status_label}\n"
            f"- Store Backpanel: {backpanel_url}\n"
            f"- Login Page: {login_url}\n"
            f"- Counter QR Standee: {standee_url}\n"
            f"- Public Customer QR URL: {public_url}\n"
        )
        hospital_html_row = (
            f"<p style='margin:0 0 6px'><strong>Hospital:</strong> {escape(pharmacy.hospital_name)}</p>"
            if pharmacy.hospital_name
            else ""
        )
        second_lic_html_row = (
            f"<p style='margin:0 0 6px'><strong>Second License:</strong> {escape(pharmacy.second_license_no)}</p>"
            if pharmacy.second_license_no
            else ""
        )
        store_html_block = (
            "<div style='background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;margin:18px 0'>"
            f"<p style='margin:0 0 8px;color:#065f46;font-weight:700'>Your ReconMart Store Information ({escape(pharmacy.slug)})</p>"
            f"<p style='margin:0 0 6px'><strong>Store Name:</strong> {escape(pharmacy.name)}</p>"
            f"{hospital_html_row}"
            f"<p style='margin:0 0 6px'><strong>Drug License No.:</strong> {escape(pharmacy.license_no)}</p>"
            f"{second_lic_html_row}"
            f"<p style='margin:0 0 6px'><strong>Status:</strong> {escape(status_label)}</p>"
            f"<p style='margin:0 0 6px'><strong>Owner Backpanel:</strong> <a href='{escape(backpanel_url)}'>{escape(backpanel_url)}</a></p>"
            f"<p style='margin:0 0 6px'><strong>Login Link:</strong> <a href='{escape(login_url)}'>{escape(login_url)}</a></p>"
            f"<p style='margin:0 0 6px'><strong>QR Standee:</strong> <a href='{escape(standee_url)}'>{escape(standee_url)}</a></p>"
            f"<p style='margin:0'><strong>Public QR Store URL:</strong> <a href='{escape(public_url)}'>{escape(public_url)}</a></p>"
            "</div>"
        )

    support_email, support_text_footer, support_html_footer = _support_contact_footer()
    text_body = f"Namaste {holder_or_store},\n\n{message}{store_text_block}{support_text_footer}\n\n— Team ReconMart"
    html_message = "<br/>".join(escape(message).splitlines())
    html_body = (
        "<div style='font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a'>"
        f"<h2 style='color:#047857;margin-bottom:10px'>{escape(subject)}</h2>"
        f"<p style='font-size:14px;color:#334155'>Namaste <strong>{escape(holder_or_store)}</strong>,</p>"
        f"<div style='font-size:14px;line-height:1.6;color:#1e293b;margin:12px 0'>{html_message}</div>"
        f"{store_html_block}"
        f"{support_html_footer}"
        "<p style='font-size:12px;color:#64748b;margin-top:8px'>Sent by ReconMart Compliance Portal.</p>"
        "</div>"
    )

    msg = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient_email],
        reply_to=[support_email],
    )
    msg.attach_alternative(html_body, "text/html")

    if attach_qr:
        qr_bytes = b""
        if pharmacy.qr_code:
            try:
                with pharmacy.qr_code.open("rb") as fh:
                    qr_bytes = fh.read()
            except Exception:
                qr_bytes = b""
        if not qr_bytes:
            pharmacy._generate_qr_code_image()
            pharmacy.save(update_fields=["qr_code", "updated_at"])
            if pharmacy.qr_code:
                try:
                    with pharmacy.qr_code.open("rb") as fh:
                        qr_bytes = fh.read()
                except Exception:
                    qr_bytes = b""
        if qr_bytes:
            msg.attach(f"{pharmacy.slug}_counter_qr.png", qr_bytes, "image/png")

    msg.send(fail_silently=False)


class PlatformBroadcastEmailView(APIView):
    """POST /api/platform/send-email/ — Send custom info & portal emails to registered users/stores."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def post(self, request):
        serializer = PlatformBroadcastEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        audience = data["audience"]
        qs = Pharmacy.objects.select_related("owner").order_by("id")
        cutoff = timezone.now() - timedelta(days=7)

        if audience == "single":
            qs = qs.filter(pk=data["pharmacy_id"])
        elif audience == "active":
            qs = qs.filter(is_active=True)
        elif audience == "blocked":
            qs = qs.filter(is_active=False)
        elif audience == "overdue":
            qs = qs.filter(
                Q(last_stock_updated_at__isnull=True) | Q(last_stock_updated_at__lt=cutoff)
            )
        elif audience == "trial":
            qs = qs.filter(plan_type=Pharmacy.PlanType.TRIAL)
        elif audience == "retail_annual":
            qs = qs.filter(plan_type=Pharmacy.PlanType.RETAIL_ANNUAL)
        elif audience == "hospital_annual":
            qs = qs.filter(plan_type=Pharmacy.PlanType.HOSPITAL_ANNUAL)

        stores = list(qs)
        if audience == "single" and not stores:
            return Response(
                {"detail": "Selected pharmacy store not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        sent_count = 0
        skipped_count = 0
        sent_recipients = []
        failed = []
        seen_emails = set()

        for pharmacy in stores:
            recipient = (pharmacy.email or getattr(pharmacy.owner, "email", "") or "").strip()
            if not recipient:
                skipped_count += 1
                continue
            if not data["include_store_links"]:
                email_key = recipient.lower()
                if email_key in seen_emails:
                    skipped_count += 1
                    continue
                seen_emails.add(email_key)

            try:
                _send_custom_store_info_email(
                    pharmacy=pharmacy,
                    recipient_email=recipient,
                    subject=data["subject"],
                    message=data["message"],
                    include_store_links=data["include_store_links"],
                    attach_qr=data["attach_qr"],
                    request=request,
                )
                sent_count += 1
                sent_recipients.append({"store": pharmacy.name, "email": recipient})
            except Exception as exc:
                failed.append({"store": pharmacy.name, "email": recipient, "error": str(exc)})

        backend_name = getattr(settings, "EMAIL_BACKEND", "").rsplit(".", 1)[-1] or "Unknown"

        if sent_count == 0 and failed:
            return Response(
                {
                    "detail": f"Email delivery failed: {failed[0]['error']}",
                    "sent_count": 0,
                    "skipped_count": skipped_count,
                    "sent_recipients": [],
                    "failed": failed,
                    "email_backend": backend_name,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if backend_name == "ConsoleEmailBackend":
            detail_msg = (
                f"Simulated send to {sent_count} store(s) in console mode — set BREVO_API_KEY on server for real inbox delivery."
            )
        else:
            detail_msg = (
                f"Accepted by {backend_name} for {sent_count} store(s)"
                + (f" ({skipped_count} skipped without email)" if skipped_count else "")
                + (f" ({len(failed)} failed)" if failed else "")
                + "."
            )

        return Response(
            {
                "detail": detail_msg,
                "sent_count": sent_count,
                "skipped_count": skipped_count,
                "sent_recipients": sent_recipients,
                "failed": failed,
                "email_backend": backend_name,
            },
            status=status.HTTP_200_OK,
        )
