from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    AdminMedicineBulkUploadView,
    AdminMedicineDetailView,
    AdminMedicineListCreateView,
    AdminMedicineSampleTemplateView,
    AdminPharmacyProfileView,
    AdminRegenerateQRView,
    AdminSendPortalEmailView,
    AdminStockUpdateLogListView,
    HealthCheckView,
    LoginPharmacyView,
    PublicPharmacyDirectoryView,
    PublicStoreDetailView,
    PublicStoreMedicinesView,
    RegisterPharmacyView,
    SendEmailOTPView,
    VerifyEmailOTPView,
)

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    # Public zero-login endpoints
    path(
        "public/directory/",
        PublicPharmacyDirectoryView.as_view(),
        name="public-directory",
    ),
    path(
        "public/store/<slug:slug>/",
        PublicStoreDetailView.as_view(),
        name="public-store-detail",
    ),
    path(
        "public/store/<slug:slug>/medicines/",
        PublicStoreMedicinesView.as_view(),
        name="public-store-medicines",
    ),
    # Auth & onboarding
    path(
        "auth/send-email-otp/",
        SendEmailOTPView.as_view(),
        name="send-email-otp",
    ),
    path(
        "auth/verify-email-otp/",
        VerifyEmailOTPView.as_view(),
        name="verify-email-otp",
    ),
    path(
        "auth/register-pharmacy/",
        RegisterPharmacyView.as_view(),
        name="register-pharmacy",
    ),
    path(
        "auth/login/",
        LoginPharmacyView.as_view(),
        name="login-pharmacy",
    ),
    path(
        "auth/token/refresh/",
        TokenRefreshView.as_view(),
        name="token-refresh",
    ),
    # Protected pharmacy admin endpoints (tenant-isolated)
    path(
        "admin/pharmacy/profile/",
        AdminPharmacyProfileView.as_view(),
        name="admin-pharmacy-profile",
    ),
    path(
        "admin/pharmacy/regenerate-qr/",
        AdminRegenerateQRView.as_view(),
        name="admin-pharmacy-regenerate-qr",
    ),
    path(
        "admin/pharmacy/send-portal-email/",
        AdminSendPortalEmailView.as_view(),
        name="admin-pharmacy-send-portal-email",
    ),
    path(
        "admin/medicines/",
        AdminMedicineListCreateView.as_view(),
        name="admin-medicines-list",
    ),
    path(
        "admin/medicines/bulk-upload/",
        AdminMedicineBulkUploadView.as_view(),
        name="admin-medicines-bulk-upload",
    ),
    path(
        "admin/medicines/sample-template/",
        AdminMedicineSampleTemplateView.as_view(),
        name="admin-medicines-sample-template",
    ),
    path(
        "admin/medicines/<int:pk>/",
        AdminMedicineDetailView.as_view(),
        name="admin-medicines-detail",
    ),
    path(
        "admin/stock-logs/",
        AdminStockUpdateLogListView.as_view(),
        name="admin-stock-logs",
    ),
]
