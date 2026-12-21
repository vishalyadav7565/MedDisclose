from datetime import timedelta
from io import BytesIO
import re

import qrcode
from PIL import Image, ImageDraw, ImageOps
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.db import models
from django.utils import timezone
from django.utils.text import slugify


def build_clean_slug(raw_value: str) -> str:
    """Normalize a pharmacy name or custom slug into a URL-safe store slug."""
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", (raw_value or "").strip())
    if cleaned:
        return cleaned[:80]
    fallback = slugify(raw_value or "STORE")
    return fallback[:80] or "STORE"


class Pharmacy(models.Model):
    """Multi-tenant Pharmacy / Hospital Store profile compliant with UPFSDA Order 01/10/2026."""

    class PharmacyType(models.TextChoices):
        RETAIL = "RETAIL", "Retail Medical Store"
        HOSPITAL = "HOSPITAL", "Hospital / In-Patient Pharmacy"

    class PlanType(models.TextChoices):
        TRIAL = "TRIAL", "Free Trial"
        RETAIL_ANNUAL = "RETAIL_ANNUAL", "Self-Update Stock ₹4,999/yr"
        HOSPITAL_ANNUAL = "HOSPITAL_ANNUAL", "Auto & ReconMart Managed ₹9,999/yr"

    owner = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="pharmacy",
    )
    slug = models.SlugField(
        max_length=80,
        unique=True,
        db_index=True,
        help_text="Permanent URL slug used in /<slug>/home (immutable after creation).",
    )
    name = models.CharField(max_length=255)
    pharmacy_type = models.CharField(
        max_length=20,
        choices=PharmacyType.choices,
        default=PharmacyType.RETAIL,
    )
    hospital_name = models.CharField(
        max_length=255,
        blank=True,
        default="",
        db_index=True,
        help_text="Hospital name if this medical store operates under a hospital.",
    )
    license_no = models.CharField(max_length=120, db_index=True)
    second_license_no = models.CharField(
        max_length=120,
        blank=True,
        default="",
        db_index=True,
    )
    license_holder_name = models.CharField(max_length=255)
    license_document = models.FileField(
        upload_to="licenses/",
        blank=True,
        null=True,
    )
    store_logo = models.ImageField(
        upload_to="logos/stores/",
        blank=True,
        null=True,
    )
    hospital_logo = models.ImageField(
        upload_to="logos/hospitals/",
        blank=True,
        null=True,
    )
    address = models.TextField()
    pincode = models.CharField(max_length=10, blank=True, default="", db_index=True)
    district = models.CharField(max_length=120, db_index=True)
    state = models.CharField(max_length=120, default="Uttar Pradesh")
    phone = models.CharField(max_length=30)
    email = models.EmailField(blank=True)
    opening_hours = models.CharField(
        max_length=120,
        default="9:00 AM - 10:00 PM",
    )
    qr_code = models.ImageField(
        upload_to="qr_codes/",
        blank=True,
        null=True,
    )
    plan_type = models.CharField(
        max_length=25,
        choices=PlanType.choices,
        default=PlanType.TRIAL,
    )
    is_active = models.BooleanField(default=True, db_index=True)
    block_reason = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Optional reason shown when store QR portal is blocked by ReconMart Admin.",
    )
    blocked_at = models.DateTimeField(null=True, blank=True)
    last_stock_updated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Pharmacy"
        verbose_name_plural = "Pharmacies"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"

    @property
    def public_url(self) -> str:
        base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        return f"{base}/{self.slug}/home"

    @property
    def is_weekly_compliant(self) -> bool:
        if not self.last_stock_updated_at:
            return False
        return self.last_stock_updated_at >= timezone.now() - timedelta(days=7)

    def _generate_unique_slug(self) -> str:
        base = build_clean_slug(self.slug or self.name).upper()
        candidate = base
        counter = 1
        while Pharmacy.objects.filter(slug__iexact=candidate).exclude(pk=self.pk).exists():
            suffix = f"-{counter}"
            candidate = f"{base[: 80 - len(suffix)]}{suffix}"
            counter += 1
        return candidate

    def _read_logo_bytes(self, logo_field) -> bytes:
        if not logo_field:
            return b""
        try:
            file_obj = getattr(logo_field, "file", None)
            if file_obj is not None:
                pos = file_obj.tell() if hasattr(file_obj, "tell") else 0
                if hasattr(file_obj, "seek"):
                    file_obj.seek(0)
                data = file_obj.read()
                if hasattr(file_obj, "seek"):
                    file_obj.seek(pos)
                if data:
                    return data
        except Exception:
            pass
        try:
            with logo_field.open("rb") as fh:
                return fh.read()
        except Exception:
            return b""

    def _generate_qr_code_image(self) -> None:
        qr = qrcode.QRCode(
            version=None,
            error_correction=qrcode.constants.ERROR_CORRECT_H,
            box_size=10,
            border=2,
        )
        qr.add_data(self.public_url)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#0f172a", back_color="#ffffff").convert("RGBA")

        logo_field = self.store_logo or self.hospital_logo
        raw_logo = self._read_logo_bytes(logo_field)
        if raw_logo:
            try:
                logo_img = Image.open(BytesIO(raw_logo)).convert("RGBA")
                qr_w, qr_h = img.size
                max_logo = max(24, int(min(qr_w, qr_h) * 0.20))
                logo_img = ImageOps.contain(
                    logo_img, (max_logo, max_logo), Image.Resampling.LANCZOS
                )
                lw, lh = logo_img.size
                pad = max(6, max_logo // 8)
                box_w = lw + pad * 2
                box_h = lh + pad * 2
                box_x = (qr_w - box_w) // 2
                box_y = (qr_h - box_h) // 2

                overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
                draw = ImageDraw.Draw(overlay)
                draw.rounded_rectangle(
                    [box_x, box_y, box_x + box_w, box_y + box_h],
                    radius=max(6, pad),
                    fill=(255, 255, 255, 255),
                    outline=(226, 232, 240, 255),
                    width=2,
                )
                img = Image.alpha_composite(img, overlay)
                img.paste(logo_img, (box_x + pad, box_y + pad), logo_img)
            except Exception:
                pass

        buffer = BytesIO()
        img.convert("RGB").save(buffer, format="PNG")
        filename = f"{self.slug}_qr.png"
        self.qr_code.save(filename, ContentFile(buffer.getvalue()), save=False)

    def save(self, *args, **kwargs):
        logo_changed = False
        if self.pk:
            prev = (
                Pharmacy.objects.filter(pk=self.pk)
                .values("slug", "store_logo", "hospital_logo")
                .first()
            )
            if prev:
                if prev["slug"] and self.slug != prev["slug"]:
                    raise ValidationError("Pharmacy slug is immutable once created.")
                if not kwargs.get("update_fields"):
                    cur_store_logo = self.store_logo.name if self.store_logo else ""
                    cur_hosp_logo = self.hospital_logo.name if self.hospital_logo else ""
                    if (
                        cur_store_logo != (prev["store_logo"] or "")
                        or cur_hosp_logo != (prev["hospital_logo"] or "")
                    ):
                        logo_changed = True
        else:
            if not self.slug:
                self.slug = self._generate_unique_slug()
            else:
                self.slug = build_clean_slug(self.slug)
                if Pharmacy.objects.filter(slug__iexact=self.slug).exists():
                    self.slug = self._generate_unique_slug()

        if not self.qr_code or logo_changed:
            self._generate_qr_code_image()

        super().save(*args, **kwargs)


class Pharmacist(models.Model):
    """Appointed Registered Pharmacist displayed on the public QR portal."""

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="pharmacists",
        on_delete=models.CASCADE,
    )
    name = models.CharField(max_length=255)
    registration_no = models.CharField(max_length=100)
    council_name = models.CharField(
        max_length=255,
        default="UP State Pharmacy Council",
    )
    photo = models.ImageField(
        upload_to="pharmacists/",
        blank=True,
        null=True,
    )
    certificate_doc = models.FileField(
        upload_to="pharmacist_certs/",
        blank=True,
        null=True,
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_active", "-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.registration_no})"


class MedicineStock(models.Model):
    """5-column UPFSDA Medicine Stock & PTR/PTC Price entry scoped to a Pharmacy tenant."""

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="medicines",
        on_delete=models.CASCADE,
        db_index=True,
    )
    manufacturer_name = models.CharField(max_length=255, db_index=True)
    brand_name = models.CharField(max_length=255, db_index=True)
    generic_drug_name = models.CharField(max_length=255, db_index=True)
    batch_number = models.CharField(
        max_length=80,
        blank=True,
        default="",
        db_index=True,
    )
    expiry_date = models.DateField(
        null=True,
        blank=True,
        db_index=True,
    )
    ptr_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        help_text="Price to Retail (Hospital)",
    )
    ptc_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        help_text="Price to Consumer",
    )
    mrp_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Maximum Retail Price",
    )
    category = models.CharField(
        max_length=120,
        default="All Medicines",
        db_index=True,
    )
    stock_quantity = models.IntegerField(default=0)
    in_stock = models.BooleanField(default=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Medicine Stock"
        verbose_name_plural = "Medicine Stock"
        ordering = ["brand_name", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["pharmacy", "brand_name", "manufacturer_name"],
                name="uniq_pharmacy_brand_manufacturer",
            )
        ]
        indexes = [
            models.Index(fields=["pharmacy", "in_stock"]),
            models.Index(fields=["pharmacy", "category"]),
        ]

    def __str__(self) -> str:
        return f"{self.brand_name} ({self.pharmacy.slug})"


class StockUpdateLog(models.Model):
    """Audit trail of weekly stock & price updates for UPFSDA compliance."""

    class UpdateType(models.TextChoices):
        MANUAL = "MANUAL", "Manual"
        CSV_EXCEL_UPLOAD = "CSV_EXCEL_UPLOAD", "CSV / Excel Upload"
        BULK_STATUS = "BULK_STATUS", "Bulk Status"

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="update_logs",
        on_delete=models.CASCADE,
    )
    update_type = models.CharField(
        max_length=30,
        choices=UpdateType.choices,
        default=UpdateType.MANUAL,
    )
    records_processed = models.IntegerField(default=0)
    remarks = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.pharmacy.slug} • {self.update_type} ({self.records_processed})"


class EmailOTP(models.Model):
    """6-digit Email OTP verification record required before pharmacy registration."""

    email = models.EmailField(db_index=True)
    code = models.CharField(max_length=6)
    is_verified = models.BooleanField(default=False)
    is_consumed = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["email", "-created_at"]),
        ]

    @property
    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at

    def __str__(self) -> str:
        return f"{self.email} ({'verified' if self.is_verified else 'pending'})"


class StoredMedia(models.Model):
    """Database-backed persistence for uploaded certificates, photos, and QR PNGs."""

    name = models.CharField(max_length=500, unique=True, db_index=True)
    content_type = models.CharField(max_length=120, default="application/octet-stream")
    data = models.BinaryField()
    size = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.size} bytes)"


class PlatformSettings(models.Model):
    """Singleton platform pricing configuration editable by ReconMart Platform Admins."""

    self_update_plan_name = models.CharField(
        max_length=120,
        default="Pharmacist Self-Update Plan",
    )
    self_update_annual_price = models.PositiveIntegerField(default=4999)
    self_update_description = models.CharField(
        max_length=255,
        default="Pharmacist or store owner updates weekly stock & PTR/PTC prices themselves.",
    )
    managed_plan_name = models.CharField(
        max_length=120,
        default="Automatic & ReconMart Managed Plan",
    )
    managed_annual_price = models.PositiveIntegerField(default=9999)
    managed_description = models.CharField(
        max_length=255,
        default="Automated stock updates plus dedicated weekly updates handled by ReconMart team.",
    )
    support_email = models.EmailField(
        blank=True,
        default="support@reconmart.com",
    )
    support_phone = models.CharField(
        max_length=30,
        blank=True,
        default="",
    )
    support_whatsapp = models.CharField(
        max_length=30,
        blank=True,
        default="",
    )
    ai_assistant_enabled = models.BooleanField(default=True)
    ai_assistant_name = models.CharField(
        max_length=80,
        blank=True,
        default="ReconMart AI Assistant",
    )
    ai_welcome_message = models.CharField(
        max_length=320,
        blank=True,
        default=(
            "Namaste! I am ReconMart AI. Ask me about store registration, UPFSDA QR compliance, "
            "annual plans, weekly stock upload, or connect with WhatsApp Support."
        ),
    )
    ai_custom_instructions = models.TextField(
        blank=True,
        default="",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Platform Pricing Settings"
        verbose_name_plural = "Platform Pricing Settings"

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self) -> str:
        return f"Pricing (Self ₹{self.self_update_annual_price} / Managed ₹{self.managed_annual_price})"


class RegistrationPopupConfig(models.Model):
    """Singleton registration recommendation & offer popup card controlled by ReconMart Admin."""

    class ThemeStyle(models.TextChoices):
        EMERALD = "emerald", "Healthcare Emerald"
        GOLD = "gold", "Festive Gold Offer"
        ROYAL = "royal", "Clinical Royal Blue"
        ROSE = "rose", "Flash Offer Rose"
        DARK = "dark", "Dark Executive Slate"

    class LayoutStyle(models.TextChoices):
        CENTER_MODAL = "center_modal", "Centered Offer Card"
        CORNER_CARD = "corner_card", "Bottom-Right Floating Card"
        TOP_SPOTLIGHT = "top_spotlight", "Top Spotlight Card"

    class CardRadius(models.TextChoices):
        ROUNDED = "rounded", "Smooth Rounded"
        PILL_SOFT = "pill_soft", "Extra Soft 3XL"
        SHARP = "sharp", "Crisp Classic"

    class ShowFrequency(models.TextChoices):
        ONCE_PER_SESSION = "once_per_session", "Once Per Session"
        ONCE_PER_UPDATE = "once_per_update", "Until Admin Changes Popup"
        ALWAYS = "always", "Every Page Visit"

    is_enabled = models.BooleanField(default=True)
    badge_text = models.CharField(
        max_length=80,
        default="Limited Launch Offer",
    )
    title = models.CharField(
        max_length=160,
        default="Register Your Pharmacy & Go Live with UPFSDA QR!",
    )
    subtitle = models.CharField(
        max_length=255,
        default="Launch your verified medicine price transparency & Counter QR standee portal in under 2 minutes.",
    )
    offer_highlight = models.CharField(
        max_length=180,
        default="Special Offer: 7-Day Free Trial + Priority Onboarding Support Included",
    )
    coupon_code = models.CharField(
        max_length=40,
        blank=True,
        default="RECON2026",
    )
    highlights = models.TextField(
        blank=True,
        default=(
            "Instant UPFSDA Counter QR Code & Printable Standee\n"
            "Self-Update & Auto-Managed Annual Plans Available\n"
            "Verified Pharmacist Photo & Dual License Display"
        ),
    )
    cta_label = models.CharField(
        max_length=60,
        default="Register Store Now",
    )
    cta_link = models.CharField(
        max_length=200,
        default="/register",
    )
    dismiss_label = models.CharField(
        max_length=60,
        default="Maybe Later",
    )
    theme_style = models.CharField(
        max_length=30,
        choices=ThemeStyle.choices,
        default=ThemeStyle.EMERALD,
    )
    layout_style = models.CharField(
        max_length=30,
        choices=LayoutStyle.choices,
        default=LayoutStyle.CENTER_MODAL,
    )
    card_radius = models.CharField(
        max_length=20,
        choices=CardRadius.choices,
        default=CardRadius.ROUNDED,
    )
    delay_seconds = models.PositiveSmallIntegerField(default=1)
    show_frequency = models.CharField(
        max_length=30,
        choices=ShowFrequency.choices,
        default=ShowFrequency.ONCE_PER_SESSION,
    )
    popup_version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Registration Popup & Offer"
        verbose_name_plural = "Registration Popup & Offers"

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self) -> str:
        state = "ON" if self.is_enabled else "OFF"
        return f"Popup ({state}, v{self.popup_version}): {self.title[:40]}"


class SupportRequest(models.Model):
    """Support / unblock inquiry submitted when a visitor or owner scans a blocked QR."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        RESOLVED = "RESOLVED", "Resolved"

    pharmacy = models.ForeignKey(
        Pharmacy,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="support_requests",
    )
    store_slug = models.CharField(max_length=80, blank=True, default="", db_index=True)
    store_name = models.CharField(max_length=255, blank=True, default="")
    contact_name = models.CharField(max_length=120)
    contact_phone = models.CharField(max_length=40)
    contact_email = models.EmailField(blank=True, default="")
    message = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
    )
    admin_note = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"[{self.status}] {self.store_slug or 'GENERAL'} — {self.contact_name} ({self.contact_phone})"


class SupplierParty(models.Model):
    """Wholesale supplier or credit customer ledger scoped to a Pharmacy tenant."""

    class PartyType(models.TextChoices):
        SUPPLIER = "SUPPLIER", "Wholesale Supplier / Distributor"
        CUSTOMER = "CUSTOMER", "Retail / Hospital Customer"

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="erp_parties",
        on_delete=models.CASCADE,
        db_index=True,
    )
    party_type = models.CharField(
        max_length=20,
        choices=PartyType.choices,
        default=PartyType.SUPPLIER,
        db_index=True,
    )
    name = models.CharField(max_length=255)
    phone = models.CharField(max_length=30, blank=True, default="")
    gstin = models.CharField(max_length=30, blank=True, default="")
    dl_number = models.CharField(max_length=100, blank=True, default="")
    address = models.TextField(blank=True, default="")
    opening_balance = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    balance_due = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        verbose_name = "ERP Party Ledger"
        verbose_name_plural = "ERP Party Ledgers"

    def __str__(self) -> str:
        return f"[{self.party_type}] {self.name} ({self.pharmacy.slug})"


class PurchaseInvoice(models.Model):
    """Purchase entry from wholesale distributor that auto-updates stock & ledger."""

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="purchase_invoices",
        on_delete=models.CASCADE,
        db_index=True,
    )
    supplier = models.ForeignKey(
        SupplierParty,
        related_name="purchases",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    supplier_name = models.CharField(max_length=255, blank=True, default="")
    invoice_no = models.CharField(max_length=80)
    invoice_date = models.DateField(default=timezone.localdate)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    balance_due = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-invoice_date", "-id"]

    def __str__(self) -> str:
        return f"PO {self.invoice_no} — {self.pharmacy.slug}"


class PurchaseItem(models.Model):
    """Line item belonging to a PurchaseInvoice."""

    purchase = models.ForeignKey(
        PurchaseInvoice,
        related_name="items",
        on_delete=models.CASCADE,
    )
    medicine = models.ForeignKey(
        MedicineStock,
        related_name="purchase_items",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    brand_name = models.CharField(max_length=255)
    manufacturer_name = models.CharField(max_length=255, default="Standard Pharma")
    generic_drug_name = models.CharField(max_length=255, blank=True, default="")
    batch_number = models.CharField(max_length=80, blank=True, default="")
    expiry_date = models.DateField(null=True, blank=True)
    qty = models.PositiveIntegerField(default=1)
    free_qty = models.PositiveIntegerField(default=0)
    purchase_rate = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    ptr_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    ptc_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    mrp_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    gst_percent = models.DecimalField(max_digits=5, decimal_places=2, default=12)
    line_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)


class SaleBill(models.Model):
    """POS Retail / Hospital GST Sales Bill scoped to a Pharmacy tenant."""

    class PaymentMode(models.TextChoices):
        CASH = "CASH", "Cash"
        UPI = "UPI", "UPI / QR"
        CARD = "CARD", "Card"
        CREDIT = "CREDIT", "Credit (Udhar)"

    pharmacy = models.ForeignKey(
        Pharmacy,
        related_name="sale_bills",
        on_delete=models.CASCADE,
        db_index=True,
    )
    customer = models.ForeignKey(
        SupplierParty,
        related_name="sale_bills",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    bill_number = models.CharField(max_length=60, db_index=True)
    bill_date = models.DateTimeField(default=timezone.now, db_index=True)
    customer_name = models.CharField(max_length=255, blank=True, default="Walk-in Patient")
    customer_phone = models.CharField(max_length=30, blank=True, default="")
    doctor_name = models.CharField(max_length=255, blank=True, default="")
    payment_mode = models.CharField(
        max_length=20,
        choices=PaymentMode.choices,
        default=PaymentMode.CASH,
    )
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    discount_percent = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    gst_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    net_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    balance_due = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-bill_date", "-id"]

    def __str__(self) -> str:
        return f"{self.bill_number} — {self.pharmacy.slug}"


class SaleBillItem(models.Model):
    """Line item belonging to a SaleBill."""

    bill = models.ForeignKey(
        SaleBill,
        related_name="items",
        on_delete=models.CASCADE,
    )
    medicine = models.ForeignKey(
        MedicineStock,
        related_name="sale_items",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    brand_name = models.CharField(max_length=255)
    batch_number = models.CharField(max_length=80, blank=True, default="")
    expiry_date = models.DateField(null=True, blank=True)
    qty = models.PositiveIntegerField(default=1)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    mrp_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    gst_percent = models.DecimalField(max_digits=5, decimal_places=2, default=12)
    line_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)


class SoftwareRelease(models.Model):
    """Hosted Electron Desktop POS / Android Companion App release downloadable on ReconMart."""

    class PlatformType(models.TextChoices):
        WINDOWS_DESKTOP = "WINDOWS_DESKTOP", "Windows Desktop POS (Electron .exe / .msi / .zip)"
        ANDROID_MOBILE = "ANDROID_MOBILE", "Android Companion App (.apk)"
        MAC_LINUX = "MAC_LINUX", "macOS / Linux Desktop (.dmg / .AppImage / .zip)"

    software_name = models.CharField(
        max_length=160,
        default="ReconMart Pharmacy POS Software",
    )
    version = models.CharField(max_length=40, default="1.0.0")
    platform = models.CharField(
        max_length=30,
        choices=PlatformType.choices,
        default=PlatformType.WINDOWS_DESKTOP,
        db_index=True,
    )
    description = models.CharField(
        max_length=255,
        blank=True,
        default="Smart Offline-First Pharmacy Billing & Inventory Software (Electron Desktop + Companion App).",
    )
    release_notes = models.TextField(blank=True, default="")
    installer_file = models.FileField(
        upload_to="software_releases/",
        blank=True,
        null=True,
    )
    external_download_url = models.URLField(max_length=500, blank=True, default="")
    file_name = models.CharField(max_length=255, blank=True, default="")
    file_size_bytes = models.BigIntegerField(default=0)
    is_active = models.BooleanField(default=True, db_index=True)
    is_latest = models.BooleanField(default=True)
    download_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-is_latest", "-created_at"]
        verbose_name = "Software Release"
        verbose_name_plural = "Software Releases"

    def __str__(self) -> str:
        return f"{self.software_name} v{self.version} ({self.platform})"




