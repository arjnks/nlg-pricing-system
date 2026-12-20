# NLG Freight Pricing System (Naver Line)

Internal web application for shipping-line freight rate management, daily updates, bitemporal history, bulk Excel imports, port-to-port enquiry, carrier comparison, multi-currency conversion (Frankfurter v2), RBAC, audit logging, and internal Excel/PDF reporting.

Strictly internal company tool. No customer-facing quotation, portal, or booking functionality exists.

## Architecture Overview
- **Backend (`backend/`):** Python 3.12+ / FastAPI / SQLAlchemy 2.0 / Alembic / openpyxl / ReportLab / APScheduler / Argon2id + JWT.
- **Frontend (`frontend/`):** React 19 / TypeScript / Vite / Tailwind CSS (Naver Line `#132958` navy & `#FF6600` orange brand tokens).
- **Database:** PostgreSQL 16 in production (`docker-compose.yml`); SQLite supported for local development and automated tests.
- **FX Provider:** [Frankfurter v2](https://frankfurter.dev/) (`https://api.frankfurter.dev/v2/rates`), supporting `USD`, `AED`, `EUR`, and `INR` with stored historical snapshots and audited Admin overrides.

## Quick Local Run (Windows PowerShell)

### 1. Backend API (already seeded & FX-synced in `backend/nlg_pricing.db`)
```powershell
cd "d:\04_Software\NLG PRICING SYSTEM\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs (dev only): `http://127.0.0.1:8000/api/docs`

### 2. Frontend UI
```powershell
cd "d:\04_Software\NLG PRICING SYSTEM\frontend"
npm run dev
```
Open: `http://localhost:5173`

### 3. CLI Utilities
```powershell
cd "d:\04_Software\NLG PRICING SYSTEM\backend"
.\.venv\Scripts\python.exe -m app.cli init-db
.\.venv\Scripts\python.exe -m app.cli seed --admin-email admin@naverline.internal --admin-password "YOUR_STRONG_PASSWORD"
.\.venv\Scripts\python.exe -m app.cli create-user --email pricing@naverline.internal --name "Pricing Staff" --password "YOUR_STRONG_PASSWORD" --role PRICING
.\.venv\Scripts\python.exe -m app.cli create-user --email importer@naverline.internal --name "Pricing Importer" --password "YOUR_STRONG_PASSWORD" --role PRICING --grant-import
.\.venv\Scripts\python.exe -m app.cli create-user --email viewer@naverline.internal --name "General Staff" --password "YOUR_STRONG_PASSWORD" --role GENERAL
.\.venv\Scripts\python.exe -m app.cli sync-fx
```

### 4. Run Automated Tests
```powershell
cd "d:\04_Software\NLG PRICING SYSTEM\backend"
.\.venv\Scripts\python.exe -m pytest -v tests/test_core_rules.py
```

## Production Deployment (Docker Compose + PostgreSQL 16)
1. Copy `.env.example` to `.env` and replace all placeholder passwords/secrets (`JWT_SECRET_KEY`, `POSTGRES_PASSWORD`, `COOKIE_SECURE=true`, `CORS_ORIGINS`).
2. Start services:
   ```bash
   docker compose up -d --build
   ```
3. Apply PostgreSQL immutability triggers & trigram indexes (one time, after `alembic upgrade head` completes):
   ```bash
   docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < deploy/postgres_triggers.sql
   ```
4. Seed master data and initial Admin account, then unset `NLG_ADMIN_PASSWORD` from `.env`:
   ```bash
   docker compose exec api python -m app.cli seed
   docker compose exec api python -m app.cli sync-fx
   ```
5. Terminate TLS 1.2+ in front of port `8080` (corporate reverse proxy / Caddy / Nginx / cloud load balancer).
6. Schedule `deploy/backup_postgres.sh` nightly via cron and back up the `uploads` Docker volume alongside database dumps.

## Known Production Follow-Ups
Review [docs/OPEN_DECISIONS_AND_RISKS.md](docs/OPEN_DECISIONS_AND_RISKS.md) before going live with real pricing teams.
