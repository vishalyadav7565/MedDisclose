import json
from pathlib import Path
import re
import shutil
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.http import FileResponse, Http404, HttpResponseRedirect, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SoftwareRelease, StoredMedia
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


def _norm_media_name(name: str) -> str:
    return str(name or "").replace("\\", "/").lstrip("/")


def _manifest_name_for(rel_name: str) -> str:
    return f"{_norm_media_name(rel_name)}.chunks.json"


def _release_is_downloadable(release: SoftwareRelease) -> bool:
    if release.external_download_url:
        return True
    if not release.installer_file:
        return False
    if release.installer_file.storage.exists(release.installer_file.name):
        return True
    return StoredMedia.objects.filter(
        name=_manifest_name_for(release.installer_file.name)
    ).exists()


def _delete_stored_chunks_for_release(rel_name: str) -> None:
    if not rel_name:
        return
    m_name = _manifest_name_for(rel_name)
    manifest_row = StoredMedia.objects.filter(name=m_name).first()
    if manifest_row:
        try:
            meta = json.loads(bytes(manifest_row.data).decode("utf-8"))
            parts = meta.get("parts") or []
            if parts:
                StoredMedia.objects.filter(name__in=parts).delete()
        except Exception:
            pass
        manifest_row.delete()


class PublicSoftwareListView(APIView):
    """GET /api/public/software/ — List active downloadable Desktop POS & Companion App releases."""

    permission_classes = [AllowAny]

    def get(self, request):
        releases = [
            rel
            for rel in SoftwareRelease.objects.filter(is_active=True).order_by(
                "-is_latest", "-created_at"
            )
            if _release_is_downloadable(rel)
        ]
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
            filename = release.file_name or Path(release.installer_file.name).name
            # 1. Try local disk or single-blob StoredMedia
            try:
                file_handle = release.installer_file.open("rb")
                SoftwareRelease.objects.filter(pk=release.pk).update(
                    download_count=F("download_count") + 1
                )
                return FileResponse(
                    file_handle,
                    as_attachment=True,
                    filename=filename,
                    content_type="application/octet-stream",
                )
            except Exception:
                pass

            # 2. Fall back to DB-persisted 5 MB chunks (survives Railway redeploys)
            manifest_row = StoredMedia.objects.filter(
                name=_manifest_name_for(release.installer_file.name)
            ).first()
            if manifest_row:
                try:
                    meta = json.loads(bytes(manifest_row.data).decode("utf-8"))
                    part_names = meta.get("parts") or []
                except Exception:
                    part_names = []

                if part_names:
                    SoftwareRelease.objects.filter(pk=release.pk).update(
                        download_count=F("download_count") + 1
                    )
                    target_disk = Path(settings.MEDIA_ROOT) / _norm_media_name(
                        release.installer_file.name
                    )

                    def stream_chunks_and_warm_disk():
                        tmp_path = target_disk.with_suffix(target_disk.suffix + ".tmp")
                        tmp_fh = None
                        try:
                            target_disk.parent.mkdir(parents=True, exist_ok=True)
                            tmp_fh = tmp_path.open("wb")
                        except Exception:
                            tmp_fh = None

                        completed_all = True
                        try:
                            for p_name in part_names:
                                row = StoredMedia.objects.filter(name=p_name).first()
                                if not row:
                                    completed_all = False
                                    break
                                chunk_bytes = bytes(row.data)
                                if tmp_fh is not None:
                                    tmp_fh.write(chunk_bytes)
                                yield chunk_bytes
                        finally:
                            if tmp_fh is not None:
                                tmp_fh.close()
                                if completed_all:
                                    try:
                                        tmp_path.replace(target_disk)
                                    except Exception:
                                        tmp_path.unlink(missing_ok=True)
                                else:
                                    tmp_path.unlink(missing_ok=True)

                    response = StreamingHttpResponse(
                        stream_chunks_and_warm_disk(),
                        content_type="application/octet-stream",
                    )
                    response["Content-Disposition"] = f'attachment; filename="{filename}"'
                    if release.file_size_bytes:
                        response["Content-Length"] = str(release.file_size_bytes)
                    return response

            if release.external_download_url:
                SoftwareRelease.objects.filter(pk=release.pk).update(
                    download_count=F("download_count") + 1
                )
                return HttpResponseRedirect(release.external_download_url)

            raise Http404("Installer file not found on server.")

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
                if release.installer_file:
                    _delete_stored_chunks_for_release(release.installer_file.name)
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
            _delete_stored_chunks_for_release(release.installer_file.name)
            try:
                release.installer_file.delete(save=False)
            except Exception:
                pass
        release.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlatformSoftwareChunkUploadView(APIView):
    """POST /api/platform/software/chunk/ — Receive & persist a 5 MB chunk in DB + disk."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload_id = re.sub(r"[^A-Za-z0-9_-]", "", str(request.data.get("upload_id") or ""))[:64]
        chunk_file = request.FILES.get("chunk")
        try:
            chunk_index = int(request.data.get("chunk_index"))
        except Exception:
            chunk_index = -1

        if not upload_id or not chunk_file or chunk_index < 0:
            return Response(
                {"detail": "Missing upload_id, chunk_index, or chunk file."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_bytes = chunk_file.read()
        chunk_name = f"software_chunks/{upload_id}/part_{chunk_index:05d}"

        chunk_dir = Path(settings.MEDIA_ROOT) / "software_chunks" / upload_id
        chunk_dir.mkdir(parents=True, exist_ok=True)
        part_path = chunk_dir / f"part_{chunk_index:05d}"
        part_path.write_bytes(raw_bytes)

        # Persist each 5 MB chunk in PostgreSQL StoredMedia so >100 MB installers survive redeploys
        StoredMedia.objects.update_or_create(
            name=chunk_name,
            defaults={
                "content_type": "application/octet-stream",
                "data": raw_bytes,
                "size": len(raw_bytes),
            },
        )

        return Response(
            {"upload_id": upload_id, "chunk_index": chunk_index, "received_bytes": len(raw_bytes)},
            status=status.HTTP_200_OK,
        )


class PlatformSoftwareChunkCompleteView(APIView):
    """POST /api/platform/software/chunk-complete/ — Assemble uploaded chunks into a SoftwareRelease."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    parser_classes = [JSONParser, FormParser]

    def post(self, request):
        upload_id = re.sub(r"[^A-Za-z0-9_-]", "", str(request.data.get("upload_id") or ""))[:64]
        raw_name = Path(str(request.data.get("file_name") or "installer.exe")).name
        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", raw_name)[:200] or "installer.exe"
        ext = Path(safe_name).suffix.lower()

        if ext not in ALLOWED_SOFTWARE_EXTENSIONS:
            return Response(
                {"detail": f"Unsupported installer format '{ext}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            total_chunks = int(request.data.get("total_chunks") or 0)
        except Exception:
            total_chunks = 0

        if not upload_id or total_chunks <= 0:
            return Response(
                {"detail": "Missing upload_id or total_chunks."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        part_names = [f"software_chunks/{upload_id}/part_{idx:05d}" for idx in range(total_chunks)]
        chunk_dir = Path(settings.MEDIA_ROOT) / "software_chunks" / upload_id

        releases_dir = Path(settings.MEDIA_ROOT) / "software_releases"
        releases_dir.mkdir(parents=True, exist_ok=True)

        target_name = safe_name
        target_path = releases_dir / target_name
        if target_path.exists():
            stem = Path(safe_name).stem
            target_name = f"{stem}_{upload_id[:8]}{ext}"
            target_path = releases_dir / target_name

        total_bytes = 0
        with target_path.open("wb") as final_fh:
            for p_name in part_names:
                disk_part = Path(settings.MEDIA_ROOT) / p_name
                if disk_part.is_file():
                    with disk_part.open("rb") as part_fh:
                        shutil.copyfileobj(part_fh, final_fh, length=1024 * 1024)
                    total_bytes += disk_part.stat().st_size
                else:
                    row = StoredMedia.objects.filter(name=p_name).first()
                    if not row:
                        target_path.unlink(missing_ok=True)
                        return Response(
                            {"detail": f"Missing uploaded chunk {p_name}."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    chunk_data = bytes(row.data)
                    final_fh.write(chunk_data)
                    total_bytes += len(chunk_data)

        shutil.rmtree(chunk_dir, ignore_errors=True)

        rel_file_path = f"software_releases/{target_name}"
        manifest_bytes = json.dumps(
            {"parts": part_names, "size": total_bytes}
        ).encode("utf-8")
        StoredMedia.objects.update_or_create(
            name=_manifest_name_for(rel_file_path),
            defaults={
                "content_type": "application/json",
                "data": manifest_bytes,
                "size": len(manifest_bytes),
            },
        )

        platform_val = str(
            request.data.get("platform") or SoftwareRelease.PlatformType.WINDOWS_DESKTOP
        ).strip()
        if platform_val not in SoftwareRelease.PlatformType.values:
            platform_val = SoftwareRelease.PlatformType.WINDOWS_DESKTOP

        is_active = str(request.data.get("is_active", "true")).lower() in ("1", "true", "yes")
        is_latest = str(request.data.get("is_latest", "true")).lower() in ("1", "true", "yes")
        external_url = str(request.data.get("external_download_url") or "").strip()

        with transaction.atomic():
            if is_latest:
                SoftwareRelease.objects.filter(platform=platform_val, is_latest=True).update(
                    is_latest=False
                )
            release = SoftwareRelease.objects.create(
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
                file_name=raw_name[:255],
                file_size_bytes=total_bytes,
                installer_file=rel_file_path,
                is_active=is_active,
                is_latest=is_latest,
            )

        return Response(
            SoftwareReleaseSerializer(release, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
