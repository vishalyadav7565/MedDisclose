from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.static import serve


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
    response = FileResponse(index_path.open("rb"), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/", include("compliance.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
elif getattr(settings, "SERVE_MEDIA", False):
    urlpatterns += [
        re_path(
            r"^media/(?P<path>.*)$",
            serve,
            {"document_root": settings.MEDIA_ROOT},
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
