from rest_framework.permissions import BasePermission


class IsPharmacyOwner(BasePermission):
    """Restricts access to authenticated users who own an active Pharmacy tenant."""

    message = "No active pharmacy store is linked to this account."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        pharmacy = getattr(user, "pharmacy", None)
        if not pharmacy:
            self.message = "No pharmacy store is linked to this account."
            return False
        if not pharmacy.is_active:
            reason = f" Reason: {pharmacy.block_reason}" if pharmacy.block_reason else ""
            self.message = (
                "This store has been blocked by ReconMart Admin. "
                f"Public QR code and store dashboard are disabled.{reason}"
            )
            return False
        return True

    def has_object_permission(self, request, view, obj):
        pharmacy = getattr(request.user, "pharmacy", None)
        if not pharmacy:
            return False
        if hasattr(obj, "pharmacy_id"):
            return obj.pharmacy_id == pharmacy.id
        return obj.id == pharmacy.id


class IsPlatformAdmin(BasePermission):
    """Restricts access to authenticated Django staff / superuser ReconMart admins."""

    message = "ReconMart Platform Admin (staff/superuser) privileges required."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and (user.is_staff or user.is_superuser)
        )
