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
    StockUpdateLog,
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

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "license_no",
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


class PharmacyPublicDetailSerializer(serializers.ModelSerializer):
    license_document_url = serializers.SerializerMethodField()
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
            "license_no",
            "license_holder_name",
            "license_document_url",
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
    class Meta:
        model = MedicineStock
        fields = [
            "id",
            "manufacturer_name",
            "brand_name",
            "generic_drug_name",
            "ptr_price",
            "ptc_price",
            "category",
            "in_stock",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]

    def validate_ptr_price(self, value: Decimal):
        if value <= 0:
            raise serializers.ValidationError("PTR price must be greater than 0.")
        return value

    def validate_ptc_price(self, value: Decimal):
        if value <= 0:
            raise serializers.ValidationError("PTC price must be greater than 0.")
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
    license_no = serializers.CharField(max_length=120)
    license_holder_name = serializers.CharField(max_length=255)
    license_document = serializers.FileField(
        required=True,
        error_messages={"required": "Drug License Certificate upload is required."},
    )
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
                    {
                        "email_otp": "Email OTP verification is required before registering."
                    }
                )
            otp_record = EmailOTP.objects.filter(
                email__iexact=email,
                is_consumed=False,
            ).first()
            if not otp_record or otp_record.is_expired:
                raise serializers.ValidationError(
                    {"email_otp": "OTP is expired or missing. Please request a new OTP."}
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
                license_no=validated_data["license_no"].strip(),
                license_holder_name=validated_data["license_holder_name"].strip(),
                license_document=validated_data.get("license_document"),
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

        user = User.objects.filter(username__iexact=raw_identifier).first()
        if not user:
            user = User.objects.filter(email__iexact=raw_identifier).first()
        if not user:
            pharmacy = Pharmacy.objects.filter(phone=raw_identifier).select_related("owner").first()
            if pharmacy:
                user = pharmacy.owner

        if not user:
            raise serializers.ValidationError("Invalid credentials.")

        authenticated = authenticate(username=user.username, password=password)
        if not authenticated:
            raise serializers.ValidationError("Invalid credentials.")
        if not authenticated.is_active:
            raise serializers.ValidationError("This user account is disabled.")

        attrs["user"] = authenticated
        return attrs


class AdminPharmacyProfileSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(read_only=True)
    license_document_url = serializers.SerializerMethodField()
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

    class Meta:
        model = Pharmacy
        fields = [
            "id",
            "slug",
            "name",
            "pharmacy_type",
            "license_no",
            "license_holder_name",
            "license_document",
            "license_document_url",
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
        ]
        read_only_fields = [
            "id",
            "slug",
            "is_active",
            "last_stock_updated_at",
        ]
        extra_kwargs = {
            "license_document": {"write_only": True, "required": False},
        }

    def get_license_document_url(self, obj):
        return _abs_url(self.context.get("request"), obj.license_document)

    def get_qr_code_url(self, obj):
        return _abs_url(self.context.get("request"), obj.qr_code)

    def get_active_pharmacist(self, obj):
        pharmacist = obj.pharmacists.filter(is_active=True).first()
        if not pharmacist:
            return None
        return PharmacistSerializer(pharmacist, context=self.context).data

    def update(self, instance, validated_data):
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
