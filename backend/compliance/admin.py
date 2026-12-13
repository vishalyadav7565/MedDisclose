from django.contrib import admin

from .models import (
    EmailOTP,
    MedicineStock,
    Pharmacist,
    Pharmacy,
    PlatformSettings,
    RegistrationPopupConfig,
    StockUpdateLog,
    SupportRequest,
)


class PharmacistInline(admin.TabularInline):
    model = Pharmacist
    extra = 0
    fields = ("name", "registration_no", "council_name", "is_active", "photo")


@admin.register(Pharmacy)
class PharmacyAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "hospital_name",
        "slug",
        "district",
        "pharmacy_type",
        "plan_type",
        "is_active",
        "last_stock_updated_at",
        "weekly_update_ok",
    )
    list_filter = ("is_active", "pharmacy_type", "plan_type", "district")
    search_fields = (
        "name",
        "hospital_name",
        "slug",
        "license_no",
        "second_license_no",
        "license_holder_name",
        "phone",
    )
    inlines = [PharmacistInline]
    readonly_fields = ("created_at", "updated_at")

    def get_readonly_fields(self, request, obj=None):
        if obj:
            return (*self.readonly_fields, "slug")
        return self.readonly_fields

    @admin.display(boolean=True, description="Weekly Update OK")
    def weekly_update_ok(self, obj: Pharmacy) -> bool:
        return obj.is_weekly_compliant


@admin.register(Pharmacist)
class PharmacistAdmin(admin.ModelAdmin):
    list_display = ("name", "registration_no", "pharmacy", "council_name", "is_active")
    list_filter = ("is_active", "council_name")
    search_fields = ("name", "registration_no", "pharmacy__name", "pharmacy__slug")


@admin.register(MedicineStock)
class MedicineStockAdmin(admin.ModelAdmin):
    list_display = (
        "brand_name",
        "generic_drug_name",
        "manufacturer_name",
        "batch_number",
        "expiry_date",
        "pharmacy",
        "category",
        "ptr_price",
        "ptc_price",
        "mrp_price",
        "in_stock",
        "updated_at",
    )
    list_filter = ("in_stock", "category", "pharmacy")
    search_fields = (
        "brand_name",
        "generic_drug_name",
        "manufacturer_name",
        "batch_number",
        "pharmacy__name",
        "pharmacy__slug",
    )


@admin.register(StockUpdateLog)
class StockUpdateLogAdmin(admin.ModelAdmin):
    list_display = (
        "pharmacy",
        "update_type",
        "records_processed",
        "remarks",
        "created_at",
    )
    list_filter = ("update_type", "created_at")
    search_fields = ("pharmacy__name", "pharmacy__slug", "remarks")
    readonly_fields = ("created_at",)


@admin.register(EmailOTP)
class EmailOTPAdmin(admin.ModelAdmin):
    list_display = ("email", "is_verified", "is_consumed", "attempts", "expires_at", "created_at")
    list_filter = ("is_verified", "is_consumed")
    search_fields = ("email",)
    readonly_fields = ("created_at",)


@admin.register(PlatformSettings)
class PlatformSettingsAdmin(admin.ModelAdmin):
    list_display = (
        "self_update_plan_name",
        "self_update_annual_price",
        "managed_plan_name",
        "managed_annual_price",
        "updated_at",
    )


@admin.register(RegistrationPopupConfig)
class RegistrationPopupConfigAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "is_enabled",
        "theme_style",
        "layout_style",
        "coupon_code",
        "popup_version",
        "updated_at",
    )


@admin.register(SupportRequest)
class SupportRequestAdmin(admin.ModelAdmin):
    list_display = (
        "store_slug",
        "store_name",
        "contact_name",
        "contact_phone",
        "status",
        "created_at",
    )
    list_filter = ("status", "created_at")
    search_fields = ("store_slug", "store_name", "contact_name", "contact_phone", "message")
    readonly_fields = ("created_at", "updated_at")
