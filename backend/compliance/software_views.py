from pathlib import Path
from urllib.parse import urlparse

from django.db import transaction
from django.db.models import F
from django.http import FileResponse, Http404, HttpResponseRedirect
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SoftwareRelease
from .permissions import IsPlatformAdmin
from .serializers import SoftwareReleaseSerializer

ALLOWED_SOFTWARE_EXTENSIONS = {
    ".exe",
    ".msi",
    ".zip",
    ".dmg",
    ".appimage",
    ".deb",
    ".rpm",
    ".gz",
    ".tar",
    ".apk",
    ".aab",
    ".7z",
    ".rar",
}


class PublicSoftwareListView(APIView):
    """GET /api/public/software/ — List active downloadable Desktop POS & Companion App releases."""

    permission_classes = [AllowAny]

    def get(self, request):
        releases = SoftwareRelease.objects.filter(is_active=True).order_by(
            "-is_latest", "-created_at"
        )
        return Response(
            SoftwareReleaseSerializer(
                releases, many=True, context={"request": request}
            ).data
        )


class PublicSoftwareDownloadView(APIView):
    """GET /api/public/software/<id>/download/ — Serve uploaded Electron/APK installer or redirect."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        release = get_object_or_404(SoftwareRelease, pk=pk, is_active=True)

        if release.installer_file:
            try:
                file_handle = release.installer_file.open("rb")
            except Exception as exc:
                if release.external_download_url:
                    SoftwareRelease.objects.filter(pk=release.pk).update(
                        download_count=F("download_count") + 1
                    )
                    return HttpResponseRedirect(release.external_download_url)
                raise Http404("Installer file not found on server.") from exc

            SoftwareRelease.objects.filter(pk=release.pk).update(
                download_count=F("download_count") + 1
            )
            filename = release.file_name or Path(release.installer_file.name).name
            return FileResponse(
                file_handle,
                as_attachment=True,
                filename=filename,
                content_type="application/octet-stream",
            )

        if release.external_download_url:
            SoftwareRelease.objects.filter(pk=release.pk).update(
                download_count=F("download_count") + 1
            )
            return HttpResponseRedirect(release.external_download_url)

        return Response(
            {"detail": "No installer file or download link configured for this release."},
            status=status.HTTP_404_NOT_FOUND,
        )


class PlatformSoftwareListCreateView(APIView):
    """GET / POST /api/platform/software/ — Super-Admin upload & manage Electron/APK releases."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        releases = SoftwareRelease.objects.all().order_by("-is_latest", "-created_at")
        return Response(
            SoftwareReleaseSerializer(
                releases, many=True, context={"request": request}
            ).data
        )

    def post(self, request):
        upload = request.FILES.get("installer_file") or request.FILES.get("file")
        external_url = str(request.data.get("external_download_url") or "").strip()

        if not upload and not external_url:
            return Response(
                {
                    "detail": "Upload an Electron installer file (.exe, .msi, .zip, .dmg, .AppImage, .apk) or enter an external download URL."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        file_name = ""
        file_size = 0
        if upload:
            ext = Path(upload.name or "").suffix.lower()
            if ext not in ALLOWED_SOFTWARE_EXTENSIONS:
                return Response(
                    {
                        "detail": (
                            f"Unsupported installer format '{ext}'. Allowed: "
                            + ", ".join(sorted(ALLOWED_SOFTWARE_EXTENSIONS))
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            file_name = Path(upload.name).name[:255]
            file_size = int(getattr(upload, "size", 0) or 0)
        elif external_url:
            file_name = Path(urlparse(external_url).path).name[:255]

        platform_val = str(
            request.data.get("platform") or SoftwareRelease.PlatformType.WINDOWS_DESKTOP
        ).strip()
        if platform_val not in SoftwareRelease.PlatformType.values:
            platform_val = SoftwareRelease.PlatformType.WINDOWS_DESKTOP

        is_active = str(request.data.get("is_active", "true")).lower() in (
            "1",
            "true",
            "yes",
        )
        is_latest = str(request.data.get("is_latest", "true")).lower() in (
            "1",
            "true",
            "yes",
        )

        with transaction.atomic():
            if is_latest:
                SoftwareRelease.objects.filter(platform=platform_val, is_latest=True).update(
                    is_latest=False
                )
            release = SoftwareRelease(
                software_name=(
                    str(request.data.get("software_name") or "").strip()
                    or "ReconMart Pharmacy POS Software"
                )[:160],
                version=(str(request.data.get("version") or "").strip() or "1.0.0")[:40],
                platform=platform_val,
                description=(
                    str(request.data.get("description") or "").strip()
                    or "Smart Offline-First Pharmacy Billing & Inventory Software."
                )[:255],
                release_notes=str(request.data.get("release_notes") or "").strip(),
                external_download_url=external_url,
                file_name=file_name,
                file_size_bytes=file_size,
                is_active=is_active,
                is_latest=is_latest,
            )
            if upload:
                release.installer_file = upload
            release.save()

        return Response(
            SoftwareReleaseSerializer(release, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class PlatformSoftwareDetailView(APIView):
    """PATCH / DELETE /api/platform/software/<id>/ — Update metadata or remove a release."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def patch(self, request, pk):
        release = get_object_or_404(SoftwareRelease, pk=pk)
        upload = request.FILES.get("installer_file") or request.FILES.get("file")

        with transaction.atomic():
            for field in (
                "software_name",
                "version",
                "platform",
                "description",
                "release_notes",
                "external_download_url",
            ):
                if field in request.data:
                    setattr(release, field, str(request.data.get(field) or "").strip())

            if "is_active" in request.data:
                release.is_active = str(request.data.get("is_active")).lower() in (
                    "1",
                    "true",
                    "yes",
                )
            if "is_latest" in request.data:
                next_latest = str(request.data.get("is_latest")).lower() in (
                    "1",
                    "true",
                    "yes",
                )
                if next_latest:
                    SoftwareRelease.objects.filter(
                        platform=release.platform, is_latest=True
                    ).exclude(pk=release.pk).update(is_latest=False)
                release.is_latest = next_latest

            if upload:
                ext = Path(upload.name or "").suffix.lower()
                if ext not in ALLOWED_SOFTWARE_EXTENSIONS:
                    return Response(
                        {"detail": f"Unsupported installer format '{ext}'."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                release.file_name = Path(upload.name).name[:255]
                release.file_size_bytes = int(getattr(upload, "size", 0) or 0)
                release.installer_file = upload

            release.save()

        return Response(
            SoftwareReleaseSerializer(release, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        release = get_object_or_404(SoftwareRelease, pk=pk)
        if release.installer_file:
            try:
                release.installer_file.delete(save=False)
            except Exception:
                pass
        release.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
