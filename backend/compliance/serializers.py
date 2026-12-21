from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import (
    EmailOTP,
    MedicineStock,
    Pharmacist,
    Pharmacy,
    PlatformSettings,
    PurchaseInvoice,
    PurchaseItem,
    RegistrationPopupConfig,
    SaleBill,
    SaleBillItem,
    SoftwareRelease,
    StockUpdateLog,
    StoredMedia,
    SupplierParty,
    SupportRequest,
    build_clean_slug,
)

User = get_user_model()


def _abs_url(request, file_field):
    if not file_field:
        return ""
    try:
        url = file_field.url
    except ValueError:
        return ""
    return request.build_absolute_uri(url) if request else url


class PharmacistSerializer(serializers.ModelSerializer):
    photo_url = serializers.SerializerMethodField()
    certificate_doc_url = serializers.SerializerMethodField()

    class Meta:
        model = Pharmacist
        fields = [
            "id",
            "name",
            "registration_no",
            "council_name",
            "photo_url",
            "certificate_doc_url",
            "is_active",
            "created_at",
        ]

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)

    def get_certificate_doc_url(self, obj):
        return _abs_url(self.context.get("request"), obj.certificate_doc)


class PharmacyDirectorySerializer(serializers.ModelSerializer):
    is_weekly_compliant = serializers.BooleanField(read_only=True)
    pharmacist_name = serializers.SerializerMethodField()
    store_logo_url = serializers.SerializerMethodField()
    hospital_logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "hospital_name",
            "store_logo_url",
            "hospital_logo_url",
            "license_no",
            "second_license_no",
            "pincode",
            "district",
            "state",
            "address",
            "phone",
            "pharmacist_name",
            "is_weekly_compliant",
            "last_stock_updated_at",
        ]

    def get_pharmacist_name(self, obj):
        active = obj.pharmacists.filter(is_active=True).first()
        return active.name if active else ""

    def get_store_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.store_logo)

    def get_hospital_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.hospital_logo)


class PharmacyPublicDetailSerializer(serializers.ModelSerializer):
    license_document_url = serializers.SerializerMethodField()
    store_logo_url = serializers.SerializerMethodField()
    hospital_logo_url = serializers.SerializerMethodField()
    qr_code_url = serializers.SerializerMethodField()
    public_url = serializers.CharField(read_only=True)
    is_weekly_compliant = serializers.BooleanField(read_only=True)
    active_pharmacist = serializers.SerializerMethodField()
    manufacturers = serializers.SerializerMethodField()
    categories = serializers.SerializerMethodField()
    stock_summary = serializers.SerializerMethodField()

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "hospital_name",
            "license_no",
            "second_license_no",
            "license_holder_name",
            "license_document_url",
            "store_logo_url",
            "hospital_logo_url",
            "address",
            "pincode",
            "district",
            "state",
            "phone",
            "email",
            "opening_hours",
            "qr_code_url",
            "public_url",
            "plan_type",
            "last_stock_updated_at",
            "is_weekly_compliant",
            "active_pharmacist",
            "manufacturers",
            "categories",
            "stock_summary",
            "created_at",
        ]

    def get_license_document_url(self, obj):
        return _abs_url(self.context.get("request"), obj.license_document)

    def get_store_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.store_logo)

    def get_hospital_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.hospital_logo)

    def get_qr_code_url(self, obj):
        return _abs_url(self.context.get("request"), obj.qr_code)

    def get_active_pharmacist(self, obj):
        pharmacist = obj.pharmacists.filter(is_active=True).first()
        if not pharmacist:
            return None
        return PharmacistSerializer(pharmacist, context=self.context).data

    def get_manufacturers(self, obj):
        return list(
            obj.medicines.order_by("manufacturer_name")
            .values_list("manufacturer_name", flat=True)
            .distinct()
        )

    def get_categories(self, obj):
        return list(
            obj.medicines.order_by("category")
            .values_list("category", flat=True)
            .distinct()
        )

    def get_stock_summary(self, obj):
        total = obj.medicines.count()
        in_stock = obj.medicines.filter(in_stock=True).count()
        return {
            "total_listed": total,
            "in_stock": in_stock,
            "out_of_stock": total - in_stock,
        }


class MedicineStockSerializer(serializers.ModelSerializer):
    expiry_date = serializers.DateField(required=False, allow_null=True)
    mrp_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
        allow_null=True,
    )

    class Meta:
        model = MedicineStock
        fields = [
            "id",
            "manufacturer_name",
            "brand_name",
            "generic_drug_name",
            "batch_number",
            "expiry_date",
            "ptr_price",
            "ptc_price",
            "mrp_price",
            "category",
            "stock_quantity",
            "in_stock",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]

    def to_internal_value(self, data):
        if hasattr(data, "get") and (
            data.get("expiry_date") == "" or data.get("mrp_price") == ""
        ):
            mutable = data.copy() if hasattr(data, "copy") else dict(data)
            if mutable.get("expiry_date") == "":
                mutable["expiry_date"] = None
            if mutable.get("mrp_price") == "":
                mutable["mrp_price"] = None
            data = mutable
        return super().to_internal_value(data)

    def validate_batch_number(self, value: str) -> str:
        return (value or "").strip()

    def validate_ptr_price(self, value: Decimal):
        if value <= 0:
            raise serializers.ValidationError("PTR price must be greater than 0.")
        return value

    def validate_ptc_price(self, value: Decimal):
        if value <= 0:
            raise serializers.ValidationError("PTC price must be greater than 0.")
        return value

    def validate_mrp_price(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("MRP must be greater than 0.")
        return value


class StockUpdateLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = StockUpdateLog
        fields = [
            "id",
            "update_type",
            "records_processed",
            "remarks",
            "created_at",
        ]


class SendEmailOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value: str) -> str:
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "An account with this email is already registered."
            )
        return email


class VerifyEmailOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_otp(self, value: str) -> str:
        code = value.strip()
        if not code.isdigit():
            raise serializers.ValidationError("OTP must be a 6-digit number.")
        return code


class RegisterPharmacySerializer(serializers.Serializer):
    # User credentials & Email OTP
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField()
    email_otp = serializers.CharField(max_length=6, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=6)

    # Pharmacy details
    name = serializers.CharField(max_length=255)
    slug = serializers.CharField(max_length=80, required=False, allow_blank=True)
    pharmacy_type = serializers.ChoiceField(
        choices=Pharmacy.PharmacyType.choices,
        default=Pharmacy.PharmacyType.RETAIL,
    )
    hospital_name = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=""
    )
    license_no = serializers.CharField(max_length=120)
    second_license_no = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=""
    )
    license_holder_name = serializers.CharField(max_length=255)
    license_document = serializers.FileField(
        required=True,
        error_messages={"required": "Drug License Certificate upload is required."},
    )
    store_logo = serializers.ImageField(required=False, allow_null=True)
    hospital_logo = serializers.ImageField(required=False, allow_null=True)
    address = serializers.CharField()
    pincode = serializers.CharField(max_length=10, required=False, allow_blank=True, default="")
    district = serializers.CharField(max_length=120)
    state = serializers.CharField(max_length=120, required=False, default="Uttar Pradesh")
    phone = serializers.CharField(max_length=30)
    opening_hours = serializers.CharField(
        max_length=120, required=False, default="9:00 AM - 10:00 PM"
    )
    plan_type = serializers.ChoiceField(
        choices=Pharmacy.PlanType.choices,
        default=Pharmacy.PlanType.TRIAL,
    )

    # Initial Pharmacist details
    pharmacist_name = serializers.CharField(max_length=255)
    pharmacist_registration_no = serializers.CharField(max_length=100)
    pharmacist_council_name = serializers.CharField(
        max_length=255, required=False, default="UP State Pharmacy Council"
    )
    pharmacist_photo = serializers.ImageField(
        required=True,
        error_messages={"required": "Pharmacist Photo upload is required."},
    )
    pharmacist_certificate_doc = serializers.FileField(
        required=False, allow_null=True
    )

    def validate_email(self, value: str) -> str:
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "An account with this email already exists."
            )
        return email

    def validate_slug(self, value: str) -> str:
        raw = (value or "").strip()
        if not raw:
            return ""
        cleaned = build_clean_slug(raw)
        if len(cleaned) < 3:
            raise serializers.ValidationError(
                "Store URL slug must be at least 3 alphanumeric characters."
            )
        if Pharmacy.objects.filter(slug__iexact=cleaned).exists():
            raise serializers.ValidationError(
                f'Store slug "{cleaned}" is already registered.'
            )
        return cleaned

    def validate(self, attrs):
        email = attrs["email"]
        supplied_otp = (attrs.get("email_otp") or "").strip()
        recent_cutoff = timezone.now() - timedelta(minutes=30)

        verified_record = EmailOTP.objects.filter(
            email__iexact=email,
            is_verified=True,
            is_consumed=False,
            created_at__gte=recent_cutoff,
        ).first()

        if not verified_record:
            if not supplied_otp:
                raise serializers.ValidationError(
                    {"email_otp": "Email OTP verification is required. Please verify your email OTP first."}
                )
            otp_record = EmailOTP.objects.filter(
                email__iexact=email,
                is_consumed=False,
            ).first()
            if not otp_record or otp_record.is_expired:
                raise serializers.ValidationError(
                    {"email_otp": "OTP is expired or missing. Please request a new OTP."}
                )
            if otp_record.attempts >= 5:
                raise serializers.ValidationError(
                    {"email_otp": "Too many failed OTP attempts. Please request a new OTP."}
                )
            if otp_record.code != supplied_otp:
                otp_record.attempts += 1
                otp_record.save(update_fields=["attempts"])
                raise serializers.ValidationError({"email_otp": "Invalid email OTP."})
            otp_record.is_verified = True
            otp_record.save(update_fields=["is_verified"])
            verified_record = otp_record

        attrs["_verified_otp"] = verified_record
        return attrs

    def _derive_unique_username(self, raw_username: str, email: str) -> str:
        base = (raw_username or email.split("@")[0]).strip()
        base = "".join(ch for ch in base if ch.isalnum() or ch in "._-@")[:120] or "owner"
        candidate = base
        idx = 1
        while User.objects.filter(username__iexact=candidate).exists():
            candidate = f"{base[:110]}_{idx}"
            idx += 1
        return candidate

    def create(self, validated_data):
        verified_otp = validated_data.pop("_verified_otp", None)
        validated_data.pop("email_otp", None)

        with transaction.atomic():
            username = self._derive_unique_username(
                validated_data.get("username", ""),
                validated_data["email"],
            )
            user = User.objects.create_user(
                username=username,
                email=validated_data["email"],
                password=validated_data["password"],
            )

            pharmacy = Pharmacy.objects.create(
                owner=user,
                slug=validated_data.get("slug", ""),
                name=validated_data["name"].strip(),
                pharmacy_type=validated_data["pharmacy_type"],
                hospital_name=(validated_data.get("hospital_name") or "").strip(),
                license_no=validated_data["license_no"].strip(),
                second_license_no=(
                    validated_data.get("second_license_no") or ""
                ).strip(),
                license_holder_name=validated_data["license_holder_name"].strip(),
                license_document=validated_data.get("license_document"),
                store_logo=validated_data.get("store_logo"),
                hospital_logo=validated_data.get("hospital_logo"),
                address=validated_data["address"].strip(),
                pincode=(validated_data.get("pincode") or "").strip(),
                district=validated_data["district"].strip(),
                state=(validated_data.get("state") or "Uttar Pradesh").strip(),
                phone=validated_data["phone"].strip(),
                email=validated_data["email"],
                opening_hours=validated_data.get("opening_hours", "9:00 AM - 10:00 PM"),
                plan_type=validated_data.get("plan_type", Pharmacy.PlanType.TRIAL),
            )

            Pharmacist.objects.create(
                pharmacy=pharmacy,
                name=validated_data["pharmacist_name"].strip(),
                registration_no=validated_data["pharmacist_registration_no"].strip(),
                council_name=validated_data.get(
                    "pharmacist_council_name", "UP State Pharmacy Council"
                ).strip(),
                photo=validated_data.get("pharmacist_photo"),
                certificate_doc=validated_data.get("pharmacist_certificate_doc"),
                is_active=True,
            )

            if verified_otp:
                verified_otp.is_consumed = True
                verified_otp.save(update_fields=["is_consumed"])

        return user, pharmacy


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        required=False,
        allow_blank=True,
        help_text="Username, email address, or registered phone number.",
    )
    username = serializers.CharField(required=False, allow_blank=True)
    email = serializers.CharField(required=False, allow_blank=True)
    phone = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        raw_identifier = (
            attrs.get("identifier")
            or attrs.get("username")
            or attrs.get("email")
            or attrs.get("phone")
            or ""
        ).strip()
        password = attrs.get("password")

        if not raw_identifier:
            raise serializers.ValidationError(
                {"identifier": "Provide username, email, or phone number."}
            )

        candidates = []
        seen_ids = set()
        for qs in (
            User.objects.filter(username__iexact=raw_identifier).order_by(
                "-is_superuser", "-is_staff", "id"
            ),
            User.objects.filter(email__iexact=raw_identifier).order_by(
                "-is_superuser", "-is_staff", "id"
            ),
        ):
            for cand in qs:
                if cand.id not in seen_ids:
                    candidates.append(cand)
                    seen_ids.add(cand.id)

        if not candidates:
            pharmacy = (
                Pharmacy.objects.filter(phone=raw_identifier)
                .select_related("owner")
                .first()
            )
            if pharmacy and pharmacy.owner:
                candidates.append(pharmacy.owner)

        if not candidates:
            raise serializers.ValidationError("Invalid credentials.")

        authenticated = None
        for cand in candidates:
            if cand.check_password(password):
                authenticated = cand
                break

        if not authenticated:
            raise serializers.ValidationError("Invalid credentials.")
        if not authenticated.is_active:
            raise serializers.ValidationError("This user account is disabled.")

        if not authenticated.is_staff and not authenticated.is_superuser:
            pharmacy = getattr(authenticated, "pharmacy", None)
            if pharmacy and not pharmacy.is_active:
                reason = (
                    f" Reason: {pharmacy.block_reason}" if pharmacy.block_reason else ""
                )
                raise serializers.ValidationError(
                    "This pharmacy store has been blocked by ReconMart Admin. "
                    f"Public QR code and store login are disabled.{reason}"
                )

        attrs["user"] = authenticated
        return attrs


class AdminPharmacyProfileSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(read_only=True)
    license_document_url = serializers.SerializerMethodField()
    store_logo_url = serializers.SerializerMethodField()
    hospital_logo_url = serializers.SerializerMethodField()
    qr_code_url = serializers.SerializerMethodField()
    public_url = serializers.CharField(read_only=True)
    is_weekly_compliant = serializers.BooleanField(read_only=True)
    active_pharmacist = serializers.SerializerMethodField()

    # Optional pharmacist write fields on PUT/PATCH
    pharmacist_name = serializers.CharField(
        write_only=True, required=False, max_length=255
    )
    pharmacist_registration_no = serializers.CharField(
        write_only=True, required=False, max_length=100
    )
    pharmacist_council_name = serializers.CharField(
        write_only=True, required=False, max_length=255
    )
    pharmacist_photo = serializers.ImageField(
        write_only=True, required=False, allow_null=True
    )
    pharmacist_certificate_doc = serializers.FileField(
        write_only=True, required=False, allow_null=True
    )
    clear_store_logo = serializers.BooleanField(
        write_only=True, required=False, default=False
    )
    clear_hospital_logo = serializers.BooleanField(
        write_only=True, required=False, default=False
    )

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "hospital_name",
            "license_no",
            "second_license_no",
            "license_holder_name",
            "license_document",
            "license_document_url",
            "store_logo",
            "store_logo_url",
            "hospital_logo",
            "hospital_logo_url",
            "address",
            "pincode",
            "district",
            "state",
            "phone",
            "email",
            "opening_hours",
            "qr_code_url",
            "public_url",
            "plan_type",
            "is_active",
            "last_stock_updated_at",
            "is_weekly_compliant",
            "active_pharmacist",
            "pharmacist_name",
            "pharmacist_registration_no",
            "pharmacist_council_name",
            "pharmacist_photo",
            "pharmacist_certificate_doc",
            "clear_store_logo",
            "clear_hospital_logo",
        ]
        read_only_fields = [
            "id",
            "slug",
            "is_active",
            "last_stock_updated_at",
        ]
        extra_kwargs = {
            "license_document": {"write_only": True, "required": False},
            "store_logo": {"write_only": True, "required": False, "allow_null": True},
            "hospital_logo": {"write_only": True, "required": False, "allow_null": True},
        }

    def get_license_document_url(self, obj):
        return _abs_url(self.context.get("request"), obj.license_document)

    def get_store_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.store_logo)

    def get_hospital_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.hospital_logo)

    def get_qr_code_url(self, obj):
        return _abs_url(self.context.get("request"), obj.qr_code)

    def get_active_pharmacist(self, obj):
        pharmacist = obj.pharmacists.filter(is_active=True).first()
        if not pharmacist:
            return None
        return PharmacistSerializer(pharmacist, context=self.context).data

    def update(self, instance, validated_data):
        clear_store_logo = validated_data.pop("clear_store_logo", False)
        clear_hospital_logo = validated_data.pop("clear_hospital_logo", False)
        pharm_fields = {
            "name": validated_data.pop("pharmacist_name", None),
            "registration_no": validated_data.pop("pharmacist_registration_no", None),
            "council_name": validated_data.pop("pharmacist_council_name", None),
            "photo": validated_data.pop("pharmacist_photo", None),
            "certificate_doc": validated_data.pop("pharmacist_certificate_doc", None),
        }

        with transaction.atomic():
            for attr, value in validated_data.items():
                setattr(instance, attr, value)
            if clear_store_logo and "store_logo" not in validated_data:
                instance.store_logo = None
            if clear_hospital_logo and "hospital_logo" not in validated_data:
                instance.hospital_logo = None
            instance.save()

            if any(v is not None for v in pharm_fields.values()):
                pharmacist = instance.pharmacists.filter(is_active=True).first()
                if not pharmacist:
                    if not pharm_fields["name"] or not pharm_fields["registration_no"]:
                        raise serializers.ValidationError(
                            {
                                "pharmacist_name": "Pharmacist name and registration_no are required when creating a pharmacist."
                            }
                        )
                    Pharmacist.objects.create(
                        pharmacy=instance,
                        name=pharm_fields["name"].strip(),
                        registration_no=pharm_fields["registration_no"].strip(),
                        council_name=(
                            pharm_fields["council_name"] or "UP State Pharmacy Council"
                        ).strip(),
                        photo=pharm_fields["photo"],
                        certificate_doc=pharm_fields["certificate_doc"],
                        is_active=True,
                    )
                else:
                    if pharm_fields["name"] is not None:
                        pharmacist.name = pharm_fields["name"].strip()
                    if pharm_fields["registration_no"] is not None:
                        pharmacist.registration_no = pharm_fields[
                            "registration_no"
                        ].strip()
                    if pharm_fields["council_name"] is not None:
                        pharmacist.council_name = pharm_fields["council_name"].strip()
                    if pharm_fields["photo"] is not None:
                        pharmacist.photo = pharm_fields["photo"]
                    if pharm_fields["certificate_doc"] is not None:
                        pharmacist.certificate_doc = pharm_fields["certificate_doc"]
                    pharmacist.save()

        return instance


class PlatformPharmacySerializer(serializers.ModelSerializer):
    """Serializer for MedDisclose Platform Admins to inspect and manage any pharmacy."""

    slug = serializers.SlugField(read_only=True)
    license_document_url = serializers.SerializerMethodField()
    store_logo_url = serializers.SerializerMethodField()
    hospital_logo_url = serializers.SerializerMethodField()
    qr_code_url = serializers.SerializerMethodField()
    public_url = serializers.CharField(read_only=True)
    is_weekly_compliant = serializers.BooleanField(read_only=True)
    owner_email = serializers.EmailField(source="owner.email", read_only=True)
    owner_username = serializers.CharField(source="owner.username", read_only=True)
    active_pharmacist = serializers.SerializerMethodField()
    medicines_count = serializers.SerializerMethodField()
    in_stock_count = serializers.SerializerMethodField()

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "hospital_name",
            "license_no",
            "second_license_no",
            "license_holder_name",
            "license_document_url",
            "store_logo_url",
            "hospital_logo_url",
            "address",
            "pincode",
            "district",
            "state",
            "phone",
            "email",
            "opening_hours",
            "qr_code_url",
            "public_url",
            "plan_type",
            "is_active",
            "block_reason",
            "blocked_at",
            "last_stock_updated_at",
            "is_weekly_compliant",
            "owner_email",
            "owner_username",
            "active_pharmacist",
            "medicines_count",
            "in_stock_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "slug",
            "blocked_at",
            "last_stock_updated_at",
            "created_at",
            "updated_at",
        ]

    def update(self, instance, validated_data):
        was_active = instance.is_active
        next_active = validated_data.get("is_active", was_active)
        instance = super().update(instance, validated_data)

        if not next_active:
            if was_active or instance.blocked_at is None:
                instance.blocked_at = timezone.now()
                instance.save(update_fields=["blocked_at", "updated_at"])
        else:
            if not was_active or instance.blocked_at is not None or instance.block_reason:
                instance.blocked_at = None
                if "block_reason" not in validated_data:
                    instance.block_reason = ""
                instance.save(update_fields=["blocked_at", "block_reason", "updated_at"])

        return instance

    def get_license_document_url(self, obj):
        return _abs_url(self.context.get("request"), obj.license_document)

    def get_store_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.store_logo)

    def get_hospital_logo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.hospital_logo)

    def get_qr_code_url(self, obj):
        return _abs_url(self.context.get("request"), obj.qr_code)

    def get_active_pharmacist(self, obj):
        pharmacist = obj.pharmacists.filter(is_active=True).first()
        if not pharmacist:
            return None
        return PharmacistSerializer(pharmacist, context=self.context).data

    def get_medicines_count(self, obj):
        return getattr(obj, "annotated_medicines_count", None) or obj.medicines.count()

    def get_in_stock_count(self, obj):
        return getattr(obj, "annotated_in_stock_count", None) or obj.medicines.filter(
            in_stock=True
        ).count()


class PlatformStockLogSerializer(serializers.ModelSerializer):
    pharmacy_id = serializers.IntegerField(source="pharmacy.id", read_only=True)
    pharmacy_name = serializers.CharField(source="pharmacy.name", read_only=True)
    pharmacy_slug = serializers.CharField(source="pharmacy.slug", read_only=True)
    hospital_name = serializers.CharField(source="pharmacy.hospital_name", read_only=True)

    class Meta:
        model = StockUpdateLog
        fields = [
            "id",
            "pharmacy_id",
            "pharmacy_name",
            "pharmacy_slug",
            "hospital_name",
            "update_type",
            "records_processed",
            "remarks",
            "created_at",
        ]


class PlatformPricingSerializer(serializers.ModelSerializer):
    ai_provider_mode = serializers.SerializerMethodField()

    class Meta:
        model = PlatformSettings
        fields = [
            "self_update_plan_name",
            "self_update_annual_price",
            "self_update_description",
            "managed_plan_name",
            "managed_annual_price",
            "managed_description",
            "support_email",
            "support_phone",
            "support_whatsapp",
            "ai_assistant_enabled",
            "ai_assistant_name",
            "ai_welcome_message",
            "ai_custom_instructions",
            "ai_provider_mode",
            "updated_at",
        ]
        read_only_fields = ["ai_provider_mode", "updated_at"]

    def get_ai_provider_mode(self, obj):
        import os

        if os.getenv("GEMINI_API_KEY", "").strip():
            return "gemini"
        if os.getenv("OPENAI_API_KEY", "").strip():
            return "openai"
        return "built_in"

    def validate_self_update_annual_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value

    def validate_managed_annual_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value


class RegistrationPopupSerializer(serializers.ModelSerializer):
    class Meta:
        model = RegistrationPopupConfig
        fields = [
            "is_enabled",
            "badge_text",
            "title",
            "subtitle",
            "offer_highlight",
            "coupon_code",
            "highlights",
            "cta_label",
            "cta_link",
            "dismiss_label",
            "theme_style",
            "layout_style",
            "card_radius",
            "delay_seconds",
            "show_frequency",
            "popup_version",
            "updated_at",
        ]
        read_only_fields = ["popup_version", "updated_at"]

    def validate_delay_seconds(self, value):
        if value < 0 or value > 30:
            raise serializers.ValidationError(
                "Delay must be between 0 and 30 seconds."
            )
        return value

    def validate_cta_link(self, value):
        cleaned = (value or "").strip()
        return cleaned or "/register"

    def update(self, instance, validated_data):
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.popup_version = (instance.popup_version or 1) + 1
        instance.save()
        return instance


class SupportRequestSerializer(serializers.ModelSerializer):
    pharmacy_id = serializers.IntegerField(source="pharmacy.id", read_only=True, allow_null=True)
    pharmacy_is_active = serializers.BooleanField(
        source="pharmacy.is_active", read_only=True, allow_null=True
    )

    class Meta:
        model = SupportRequest
        fields = [
            "id",
            "pharmacy_id",
            "pharmacy_is_active",
            "store_slug",
            "store_name",
            "contact_name",
            "contact_phone",
            "contact_email",
            "message",
            "status",
            "admin_note",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "pharmacy_id",
            "pharmacy_is_active",
            "created_at",
            "updated_at",
        ]

    def validate_contact_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Please enter your name.")
        return cleaned

    def validate_contact_phone(self, value):
        cleaned = (value or "").strip()
        if len(cleaned) < 6:
            raise serializers.ValidationError("Please enter a valid mobile/phone number.")
        return cleaned

    def validate_message(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Please write a short message for support.")
        return cleaned


class PlatformBroadcastEmailSerializer(serializers.Serializer):
    AUDIENCE_CHOICES = (
        ("all", "All Registered Stores"),
        ("active", "Active Stores Only"),
        ("blocked", "Blocked Stores Only"),
        ("overdue", "Weekly Stock Overdue Stores"),
        ("trial", "Free Trial Plan Stores"),
        ("retail_annual", "Self-Update Annual Plan Stores"),
        ("hospital_annual", "Auto & Managed Plan Stores"),
        ("single", "Single Store"),
    )

    audience = serializers.ChoiceField(choices=AUDIENCE_CHOICES, default="all")
    pharmacy_id = serializers.IntegerField(required=False, allow_null=True)
    subject = serializers.CharField(max_length=200)
    message = serializers.CharField()
    include_store_links = serializers.BooleanField(default=True)
    attach_qr = serializers.BooleanField(default=False)

    def validate_subject(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Email subject is required.")
        return cleaned

    def validate_message(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Email message body is required.")
        return cleaned

    def validate(self, attrs):
        if attrs.get("audience") == "single" and not attrs.get("pharmacy_id"):
            raise serializers.ValidationError(
                {"pharmacy_id": "Please select a store when sending to a single store."}
            )
        return attrs


class PublicAIChatMessageSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=(("user", "user"), ("assistant", "assistant")))
    content = serializers.CharField(max_length=2000)


class PublicAIChatSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=1500)
    store_slug = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    history = PublicAIChatMessageSerializer(many=True, required=False, default=list)

    def validate_message(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Please enter a message.")
        return cleaned


class SupplierPartySerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierParty
        fields = [
            "id",
            "party_type",
            "name",
            "phone",
            "gstin",
            "dl_number",
            "address",
            "opening_balance",
            "balance_due",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Party name is required.")
        return cleaned


class PurchaseItemSerializer(serializers.ModelSerializer):
    medicine_id = serializers.IntegerField(required=False, allow_null=True)
    expiry_date = serializers.DateField(required=False, allow_null=True)
    mrp_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False, allow_null=True
    )

    class Meta:
        model = PurchaseItem
        fields = [
            "id",
            "medicine_id",
            "brand_name",
            "manufacturer_name",
            "generic_drug_name",
            "batch_number",
            "expiry_date",
            "qty",
            "free_qty",
            "purchase_rate",
            "ptr_price",
            "ptc_price",
            "mrp_price",
            "gst_percent",
            "line_total",
        ]
        read_only_fields = ["id", "line_total"]


class PurchaseInvoiceSerializer(serializers.ModelSerializer):
    items = PurchaseItemSerializer(many=True)
    supplier_id = serializers.IntegerField(required=False, allow_null=True)

    class Meta:
        model = PurchaseInvoice
        fields = [
            "id",
            "supplier_id",
            "supplier_name",
            "invoice_no",
            "invoice_date",
            "total_amount",
            "amount_paid",
            "balance_due",
            "notes",
            "items",
            "created_at",
        ]
        read_only_fields = ["id", "total_amount", "balance_due", "created_at"]

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("Add at least one medicine item to the purchase invoice.")
        return value


class SaleBillItemSerializer(serializers.ModelSerializer):
    medicine_id = serializers.IntegerField(required=False, allow_null=True)
    expiry_date = serializers.DateField(required=False, allow_null=True)
    mrp_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False, allow_null=True
    )

    class Meta:
        model = SaleBillItem
        fields = [
            "id",
            "medicine_id",
            "brand_name",
            "batch_number",
            "expiry_date",
            "qty",
            "unit_price",
            "mrp_price",
            "gst_percent",
            "line_total",
        ]
        read_only_fields = ["id", "line_total"]


class SaleBillSerializer(serializers.ModelSerializer):
    items = SaleBillItemSerializer(many=True)
    customer_id = serializers.IntegerField(required=False, allow_null=True)

    class Meta:
        model = SaleBill
        fields = [
            "id",
            "customer_id",
            "bill_number",
            "bill_date",
            "customer_name",
            "customer_phone",
            "doctor_name",
            "payment_mode",
            "subtotal",
            "discount_percent",
            "discount_amount",
            "gst_amount",
            "net_total",
            "amount_paid",
            "balance_due",
            "notes",
            "items",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "bill_number",
            "bill_date",
            "subtotal",
            "discount_amount",
            "gst_amount",
            "net_total",
            "balance_due",
            "created_at",
        ]

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("Add at least one medicine item to the bill.")
        return value


def _human_size(num_bytes: int) -> str:
    if not num_bytes or num_bytes <= 0:
        return ""
    units = ["B", "KB", "MB", "GB"]
    size = float(num_bytes)
    idx = 0
    while size >= 1024 and idx < len(units) - 1:
        size /= 1024.0
        idx += 1
    return f"{size:.1f} {units[idx]}" if idx >= 2 else f"{int(round(size))} {units[idx]}"


class SoftwareReleaseSerializer(serializers.ModelSerializer):
    platform_label = serializers.CharField(source="get_platform_display", read_only=True)
    file_size_display = serializers.SerializerMethodField()
    has_uploaded_file = serializers.SerializerMethodField()
    file_available_on_server = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = SoftwareRelease
        fields = [
            "id",
            "software_name",
            "version",
            "platform",
            "platform_label",
            "description",
            "release_notes",
            "file_name",
            "file_size_bytes",
            "file_size_display",
            "external_download_url",
            "download_url",
            "has_uploaded_file",
            "file_available_on_server",
            "is_active",
            "is_latest",
            "download_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "file_name",
            "file_size_bytes",
            "download_count",
            "created_at",
            "updated_at",
        ]

    def get_file_size_display(self, obj):
        return _human_size(obj.file_size_bytes)

    def get_has_uploaded_file(self, obj):
        return bool(obj.installer_file)

    def get_file_available_on_server(self, obj):
        if obj.external_download_url:
            return True
        if not obj.installer_file:
            return False
        norm_name = str(obj.installer_file.name or "").replace("\\", "/").lstrip("/")
        if obj.installer_file.storage.exists(obj.installer_file.name):
            return True
        return StoredMedia.objects.filter(name=f"{norm_name}.chunks.json").exists()

    def get_download_url(self, obj):
        if not obj.installer_file and not obj.external_download_url:
            return ""
        path = f"/api/public/software/{obj.id}/download/"
        req = self.context.get("request")
        return req.build_absolute_uri(path) if req else path
