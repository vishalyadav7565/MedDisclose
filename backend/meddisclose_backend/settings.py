import importlib.util
import os
from datetime import timedelta
from pathlib import Path
from urllib.parse import unquote, urlparse
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv(
    "DJANGO_SECRET_KEY",
    "django-insecure-meddisclose-up-dev-key-change-in-production",
)

RAILWAY_PUBLIC_DOMAIN = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip()
CUSTOM_DOMAIN = os.getenv("CUSTOM_DOMAIN", "").strip()

DEBUG = os.getenv(
    "DJANGO_DEBUG",
    "False" if (RAILWAY_PUBLIC_DOMAIN or CUSTOM_DOMAIN or os.getenv("RAILWAY_ENVIRONMENT")) else "True",
).lower() in ("1", "true", "yes")

_raw_allowed_hosts = os.getenv("ALLOWED_HOSTS") or os.getenv("DJANGO_ALLOWED_HOSTS") or ""
ALLOWED_HOSTS = [
    h.strip()
    for h in (
        _raw_allowed_hosts
        or "localhost,127.0.0.1,reconmart.com,www.reconmart.com,reconmart.up.railway.app,.up.railway.app"
    ).split(",")
    if h.strip()
]
for _required_host in (
    "reconmart.com",
    "www.reconmart.com",
    "reconmart.up.railway.app",
    ".up.railway.app",
    RAILWAY_PUBLIC_DOMAIN,
    CUSTOM_DOMAIN,
):
    if _required_host and _required_host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(_required_host)

_default_frontend_url = (
    f"https://{CUSTOM_DOMAIN}"
    if CUSTOM_DOMAIN
    else (
        f"https://{RAILWAY_PUBLIC_DOMAIN}"
        if RAILWAY_PUBLIC_DOMAIN
        else "http://localhost:5173"
    )
)
FRONTEND_URL = os.getenv("FRONTEND_URL", _default_frontend_url).rstrip("/")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt",
    "django_filters",
    # Local apps
    "compliance",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    *(
        ["whitenoise.middleware.WhiteNoiseMiddleware"]
        if importlib.util.find_spec("whitenoise")
        else []
    ),
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "meddisclose_backend.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "meddisclose_backend.wsgi.application"
ASGI_APPLICATION = "meddisclose_backend.asgi.application"

# Database configuration: DATABASE_URL (Railway) or DB_ENGINE=postgres, SQLite fallback locally
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
DB_ENGINE = os.environ.get("DB_ENGINE", "sqlite").lower()

if DATABASE_URL.startswith(("postgres://", "postgresql://")):
    parsed_db = urlparse(DATABASE_URL)
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": parsed_db.path.lstrip("/"),
            "USER": unquote(parsed_db.username or ""),
            "PASSWORD": unquote(parsed_db.password or ""),
            "HOST": parsed_db.hostname or "localhost",
            "PORT": str(parsed_db.port or 5432),
            "CONN_MAX_AGE": 600,
        }
    }
elif DB_ENGINE in ("postgres", "postgresql"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("POSTGRES_DB", "meddisclose_up"),
            "USER": os.environ.get("POSTGRES_USER", "postgres"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "postgres"),
            "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": 600,
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

FRONTEND_DIST_DIR = next(
    (
        candidate
        for candidate in (BASE_DIR / "frontend_dist", BASE_DIR.parent / "dist")
        if (candidate / "index.html").is_file()
    ),
    None,
)
if FRONTEND_DIST_DIR is not None:
    WHITENOISE_ROOT = FRONTEND_DIST_DIR

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
# Stream multi-MB Electron installers (.exe / .zip) through temp disk rather than RAM
FILE_UPLOAD_MAX_MEMORY_SIZE = 25 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 25 * 1024 * 1024

STORAGES = {
    "default": {
        "BACKEND": "compliance.storage.DatabaseMediaStorage",
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS Configuration
_default_cors_origins = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    "https://reconmart.com,https://www.reconmart.com,"
    "https://reconmart.up.railway.app"
)
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in (os.getenv("CORS_ALLOWED_ORIGINS") or _default_cors_origins).split(",")
    if origin.strip()
]
for _cors_origin in (
    "https://reconmart.com",
    "https://www.reconmart.com",
    "https://reconmart.up.railway.app",
    FRONTEND_URL,
    f"https://{CUSTOM_DOMAIN}" if CUSTOM_DOMAIN else "",
    f"https://{RAILWAY_PUBLIC_DOMAIN}" if RAILWAY_PUBLIC_DOMAIN else "",
):
    if _cors_origin and _cors_origin not in CORS_ALLOWED_ORIGINS:
        CORS_ALLOWED_ORIGINS.append(_cors_origin)

CORS_ALLOWED_ORIGIN_REGEXES = [
    r.strip()
    for r in os.getenv(
        "CORS_ALLOWED_ORIGIN_REGEXES",
        r"^https://.*\.vercel\.app$,^https://.*\.netlify\.app$,^https://.*\.up\.railway\.app$",
    ).split(",")
    if r.strip()
]
CORS_ALLOW_CREDENTIALS = True

_default_csrf_origins = (
    "https://reconmart.com,https://www.reconmart.com,"
    "https://reconmart.up.railway.app,https://*.up.railway.app"
)
CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in (os.getenv("CSRF_TRUSTED_ORIGINS") or _default_csrf_origins).split(",")
    if origin.strip()
]
for _csrf_origin in (
    "https://reconmart.com",
    "https://www.reconmart.com",
    "https://reconmart.up.railway.app",
    "https://*.up.railway.app",
    FRONTEND_URL,
    f"https://{CUSTOM_DOMAIN}" if CUSTOM_DOMAIN else "",
    f"https://{RAILWAY_PUBLIC_DOMAIN}" if RAILWAY_PUBLIC_DOMAIN else "",
):
    if _csrf_origin and _csrf_origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(_csrf_origin)

SERVE_MEDIA = os.environ.get("SERVE_MEDIA", "True").lower() in ("1", "true", "yes")

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Django REST Framework
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.AllowAny",
    ),
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
    "DEFAULT_PAGINATION_CLASS": "compliance.pagination.StandardResultsPagination",
    "PAGE_SIZE": 25,
}

# SimpleJWT Configuration
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=12),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": False,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# Email / OTP Configuration (Brevo HTTPS API preferred for Railway, SMTP fallback, Console locally)
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()
EMAIL_HOST = os.getenv("EMAIL_HOST", "").strip()
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "").strip()
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "").strip()
if not BREVO_API_KEY and EMAIL_HOST_PASSWORD.startswith("xkeysib-"):
    BREVO_API_KEY = EMAIL_HOST_PASSWORD

EMAIL_PORT = int(os.getenv("EMAIL_PORT", "587"))
EMAIL_USE_SSL = os.getenv("EMAIL_USE_SSL", "False").lower() in ("1", "true", "yes")
if EMAIL_USE_SSL:
    EMAIL_USE_TLS = False
elif EMAIL_PORT == 465 and "EMAIL_USE_TLS" not in os.environ:
    EMAIL_USE_SSL = True
    EMAIL_USE_TLS = False
else:
    EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", "True").lower() in ("1", "true", "yes")
    if EMAIL_USE_TLS:
        EMAIL_USE_SSL = False
EMAIL_TIMEOUT = int(os.getenv("EMAIL_TIMEOUT", "15"))

if BREVO_API_KEY:
    EMAIL_BACKEND = "compliance.email_backends.BrevoAPIEmailBackend"
elif EMAIL_HOST and EMAIL_HOST_PASSWORD:
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

DEFAULT_FROM_EMAIL = os.getenv(
    "DEFAULT_FROM_EMAIL", "ReconMart <noreply@reconmart.com>"
)
OTP_EXPIRY_MINUTES = int(os.getenv("OTP_EXPIRY_MINUTES", "10"))
GOOGLE_SITE_VERIFICATION = os.getenv("GOOGLE_SITE_VERIFICATION", "").strip()

