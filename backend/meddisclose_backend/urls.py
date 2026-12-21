from io import BytesIO
import mimetypes
from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404, HttpResponse
from django.urls import include, path, re_path
from django.views.static import serve

from compliance.models import StoredMedia
from compliance.seo_views import apply_route_seo_meta, robots_txt_view, sitemap_xml_view


def serve_spa_asset(request, subdir, path):
    dist_dir = getattr(settings, "FRONTEND_DIST_DIR", None)
    if not dist_dir:
        raise Http404("Frontend build not found.")
    return serve(request, path, document_root=dist_dir / subdir)


def serve_spa_index(request, *_args, **_kwargs):
    dist_dir = getattr(settings, "FRONTEND_DIST_DIR", None)
    index_path = dist_dir / "index.html" if dist_dir else None
    if not index_path or not index_path.is_file():
        raise Http404("Frontend build not found.")
    html_text = index_path.read_text(encoding="utf-8")
    html_text = apply_route_seo_meta(html_text, request)
    response = FileResponse(
        BytesIO(html_text.encode("utf-8")),
        content_type="text/html; charset=utf-8",
    )
    response["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


def serve_media_file(request, path):
    try:
        return serve(request, path, document_root=settings.MEDIA_ROOT)
    except Http404:
        norm_path = str(path or "").replace("\\", "/").lstrip("/")
        row = StoredMedia.objects.filter(name=norm_path).first()
        if not row:
            raise
        try:
            target = Path(settings.MEDIA_ROOT) / norm_path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(bytes(row.data))
        except Exception:
            pass
        content_type = (
            row.content_type
            or mimetypes.guess_type(norm_path)[0]
            or "application/octet-stream"
        )
        response = HttpResponse(bytes(row.data), content_type=content_type)
        response["Cache-Control"] = "public, max-age=86400"
        return response


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("robots.txt", robots_txt_view, name="robots-txt"),
    path("sitemap.xml", sitemap_xml_view, name="sitemap-xml"),
    path("api/", include("compliance.urls")),
]

if settings.DEBUG or getattr(settings, "SERVE_MEDIA", False):
    urlpatterns += [
        re_path(
            r"^media/(?P<path>.*)$",
            serve_media_file,
        ),
    ]

urlpatterns += [
    re_path(
        r"^assets/(?P<path>.*)$",
        serve_spa_asset,
        {"subdir": "assets"},
    ),
    re_path(
        r"^images/(?P<path>.*)$",
        serve_spa_asset,
        {"subdir": "images"},
    ),
    re_path(
        r"^(?!api/|media/|static/|django-admin/|assets/|images/).*$",
        serve_spa_index,
    ),
]
