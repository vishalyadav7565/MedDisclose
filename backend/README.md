# MedDisclose UP — Django REST Framework Backend

Multi-tenant SaaS backend for **MedDisclose UP** (UPFSDA Order Dated `01/10/2026` Pharmacy Compliance & PTR/PTC Price Disclosure Portal).

## Setup & Local Development

1. **Create & activate virtual environment**
   ```bash
   cd backend
   python -m venv .venv
   # Windows PowerShell:
   .venv\Scripts\Activate.ps1
   # Linux/macOS:
   # source .venv/bin/activate
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   - Defaults to SQLite locally (`DB_ENGINE=sqlite`).
   - Set `DB_ENGINE=postgres` with `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` for PostgreSQL.

4. **Run migrations & seed demo stores**
   ```bash
   python manage.py makemigrations
   python manage.py migrate
   python manage.py seed_demo_data
   ```
   Demo owner logins seeded:
   - `demomedical` / `DemoPass@123` (`DEMOMEDICALSTORE`)
   - `bhagwatimedical` / `DemoPass@123` (`BHAGWATIMEDICALSTORE`)

5. **Create Super Admin & run server**
   ```bash
   python manage.py createsuperuser
   python manage.py runserver 8000
   ```

6. **Run tests**
   ```bash
   python manage.py test
   ```

## Docker Deployment (PostgreSQL + Gunicorn)

From the project root (`Pharmacy soft/`):

1. **Build and start PostgreSQL + Django backend**
   ```bash
   docker compose up --build -d
   ```
   - Exposes API & Django Admin at `http://localhost:8000`
   - Healthcheck endpoint: `GET http://localhost:8000/api/health/`
   - Automatically runs `migrate`, `collectstatic`, and seeds `DEMOMEDICALSTORE` + `BHAGWATIMEDICALSTORE` when `SEED_DEMO_DATA=true`.

2. **Create a Django Super Admin inside Docker**
   ```bash
   docker compose exec backend python manage.py createsuperuser
   ```

