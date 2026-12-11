#!/bin/sh
set -e

if [ -n "${DATABASE_URL}" ] || [ "${DB_ENGINE}" = "postgres" ] || [ "${DB_ENGINE}" = "postgresql" ]; then
  echo "Waiting for PostgreSQL..."
  python - <<'EOF'
import os, socket, time
from urllib.parse import urlparse

db_url = os.environ.get("DATABASE_URL", "").strip()
if db_url.startswith(("postgres://", "postgresql://")):
    parsed = urlparse(db_url)
    host = parsed.hostname or "db"
    port = int(parsed.port or 5432)
else:
    host = os.environ.get("POSTGRES_HOST", "db")
    port = int(os.environ.get("POSTGRES_PORT", "5432"))

for _ in range(30):
    try:
        with socket.create_connection((host, port), timeout=2):
            break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit(f"PostgreSQL at {host}:{port} did not become reachable in time.")
EOF
fi

python manage.py migrate --noinput
python manage.py collectstatic --noinput

if [ -n "${DJANGO_SUPERUSER_USERNAME}" ] || [ -n "${DJANGO_SUPERUSER_EMAIL}" ]; then
  if [ -n "${DJANGO_SUPERUSER_PASSWORD}" ]; then
    python - <<'EOF'
import os, django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "meddisclose_backend.settings")
django.setup()
from django.contrib.auth import get_user_model

User = get_user_model()
email = (os.environ.get("DJANGO_SUPERUSER_EMAIL") or "admin@meddiscloseup.in").strip().lower()
username = (os.environ.get("DJANGO_SUPERUSER_USERNAME") or email.split("@")[0]).strip()
password = os.environ.get("DJANGO_SUPERUSER_PASSWORD", "").strip()

if username and password:
    user = User.objects.filter(username__iexact=username).first()
    created = False
    if not user:
        user = User.objects.create(
            username=username,
            email=email,
            is_staff=True,
            is_superuser=True,
            is_active=True,
        )
        created = True
    else:
        user.username = username
        user.email = email
        user.is_staff = True
        user.is_superuser = True
        user.is_active = True
    user.set_password(password)
    user.save()
    print(f"Platform superuser {'created' if created else 'synced'}: {user.username} ({user.email})")
EOF
  fi
fi

if [ "${SEED_DEMO_DATA}" = "true" ] || [ "${SEED_DEMO_DATA}" = "1" ]; then
  python manage.py seed_demo_data
elif [ -z "${SEED_DEMO_DATA}" ]; then
  python - <<'EOF'
import os, django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "meddisclose_backend.settings")
django.setup()
from django.core.management import call_command
from compliance.models import Pharmacy

if not Pharmacy.objects.exists():
    call_command("seed_demo_data")
EOF
fi

exec gunicorn meddisclose_backend.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${GUNICORN_WORKERS:-3}" \
  --timeout "${GUNICORN_TIMEOUT:-120}" \
  --access-logfile - \
  --error-logfile -
