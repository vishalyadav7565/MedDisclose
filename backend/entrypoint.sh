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

if [ -n "${DJANGO_SUPERUSER_USERNAME}" ] && [ -n "${DJANGO_SUPERUSER_PASSWORD}" ]; then
  DJANGO_SUPERUSER_EMAIL="${DJANGO_SUPERUSER_EMAIL:-admin@meddiscloseup.in}" \
    python manage.py createsuperuser --noinput || true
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
