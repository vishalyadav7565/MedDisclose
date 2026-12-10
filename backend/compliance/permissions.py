from rest_framework.permissions import BasePermission


class IsPharmacyOwner(BasePermission):
    """Restricts access to authenticated users who own an active Pharmacy tenant."""

    message = "No active pharmacy store is linked to this account."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        pharmacy = getattr(user, "pharmacy", None)
        return bool(pharmacy and pharmacy.is_active)

    def has_object_permission(self, request, view, obj):
        pharmacy = getattr(request.user, "pharmacy", None)
        if not pharmacy:
            return False
        if hasattr(obj, "pharmacy_id"):
            return obj.pharmacy_id == pharmacy.id
        return obj.id == pharmacy.id


class IsPlatformAdmin(BasePermission):
    """Restricts access to authenticated Django staff / superuser MedDisclose admins."""

    message = "MedDisclose Platform Admin (staff/superuser) privileges required."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and (user.is_staff or user.is_superuser)
        )
