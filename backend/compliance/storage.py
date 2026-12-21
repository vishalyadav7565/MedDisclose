import mimetypes
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage
from django.db.utils import OperationalError, ProgrammingError


class DatabaseMediaStorage(FileSystemStorage):
    """Stores media on local disk and mirrors bytes into PostgreSQL StoredMedia.

    Ensures uploaded license documents, pharmacist photos/certificates, and QR
    codes survive ephemeral container redeploys (e.g. Railway) without needing
    an external object store.
    """

    @staticmethod
    def _norm(name: str) -> str:
        return str(name or "").replace("\\", "/").lstrip("/")

    def _save(self, name, content):
        raw_bytes = b""
        try:
            if hasattr(content, "seek"):
                content.seek(0)
            raw_bytes = content.read()
            if hasattr(content, "seek"):
                content.seek(0)
        except Exception:
            raw_bytes = b""

        saved_name = super()._save(name, content)
        norm_name = self._norm(saved_name)

        # Mirror small/medium assets (<= 100 MB) into PostgreSQL StoredMedia for
        # ephemeral container persistence while keeping large binaries safe on disk.
        if raw_bytes and len(raw_bytes) <= 100 * 1024 * 1024:
            content_type = (
                getattr(content, "content_type", None)
                or mimetypes.guess_type(norm_name)[0]
                or "application/octet-stream"
            )
            try:
                from compliance.models import StoredMedia

                StoredMedia.objects.update_or_create(
                    name=norm_name,
                    defaults={
                        "content_type": content_type[:120],
                        "data": raw_bytes,
                        "size": len(raw_bytes),
                    },
                )
            except Exception:
                pass

        return saved_name

    def _open(self, name, mode="rb"):
        if super().exists(name):
            return super()._open(name, mode)
        norm_name = self._norm(name)
        try:
            from compliance.models import StoredMedia

            row = StoredMedia.objects.filter(name=norm_name).first()
            if row:
                return ContentFile(bytes(row.data), name=name)
        except (OperationalError, ProgrammingError):
            pass
        return super()._open(name, mode)

    def exists(self, name):
        if super().exists(name):
            return True
        norm_name = self._norm(name)
        try:
            from compliance.models import StoredMedia

            return StoredMedia.objects.filter(name=norm_name).exists()
        except (OperationalError, ProgrammingError):
            return False

    def delete(self, name):
        super().delete(name)
        norm_name = self._norm(name)
        try:
            from compliance.models import StoredMedia

            StoredMedia.objects.filter(name=norm_name).delete()
        except (OperationalError, ProgrammingError):
            pass
