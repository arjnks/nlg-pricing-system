# Free Hosting Rollout Guide ($0/month): Cloudflare Pages + R2 + Render Free + Neon Free

## Already Provisioned on Your Cloudflare Account
- **Account ID:** `240659444eb9aebaa605faa576111350`
- **Cloudflare Pages Project:** `nlg-pricing-system` -> **`https://nlg-pricing-system.pages.dev`**
- **Cloudflare R2 Bucket:** `nlg-pricing-uploads` (`APAC`, Standard, 10 GB/month free, `$0` egress)
  - S3 Endpoint: `https://240659444eb9aebaa605faa576111350.r2.cloudflarestorage.com`

## Architecture
- **Frontend UI + Same-Origin Proxy:** Cloudflare Pages (`frontend/dist` + `frontend/functions/api/[[path]].js` proxying `/api/*` to Render so `SameSite=Lax` HTTP-only refresh cookies work in all browsers).
- **Persistent Excel Upload Storage:** Cloudflare R2 (`backend/app/services/storage.py` auto-switches to R2 when `R2_*` env vars are set; falls back to local disk in dev/tests).
- **Backend API:** Render Free Web Service (`render.yaml`, Docker, `--workers 1`).
- **Database:** Neon Free Postgres (`1 GB` per project, permanent, does **not** expire after 30 days).
- **Scheduled FX Sync:** GitHub Actions cron (`.github/workflows/fx_sync.yml`, every 6 hours) calling `POST /api/v1/fx/internal-sync` with `X-Cron-Secret`.

## Remaining 4 Manual Steps (Require External Accounts / Secrets)

### 1. Create Neon Free Postgres
1. Create a free database at `https://neon.tech`.
2. Copy its PostgreSQL connection string (`postgresql://...sslmode=require`).

### 2. Create a Scoped Cloudflare R2 API Token
1. Open Cloudflare Dashboard -> **R2** -> **Manage R2 API Tokens** -> **Create API token**.
2. Grant **Object Read & Write** scoped **only** to bucket `nlg-pricing-uploads`.
3. Save the **Access Key ID** and **Secret Access Key** (shown once).

### 3. Push Code to a Private GitHub Repo & Connect Both Render and Pages
```powershell
cd "d:\04_Software\NLG PRICING SYSTEM"
git init
git add .
git commit -m "NLG Freight Pricing System"
git branch -M main
git remote add origin https://github.com/<your-user>/<private-repo>.git
git push -u origin main
```
- **Render:** `https://dashboard.render.com` -> **New +** -> **Blueprint** -> pick the private repo. Fill:
  - `DATABASE_URL` (Neon URL)
  - `R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY` (from Step 2)
  - `NLG_ADMIN_EMAIL` & `NLG_ADMIN_PASSWORD` (strong unique password; delete `NLG_ADMIN_PASSWORD` from Render env after first boot!)
- **One-time PostgreSQL triggers** (run in Render Shell after first green deploy):
  ```bash
  python -m scripts.apply_pg_triggers
  ```
- **Cloudflare Pages:** Connect the same private repo to Pages project `nlg-pricing-system` (build settings already configured: root `frontend`, command `npm run build`, output `dist`). If your Render URL is not `https://nlg-pricing-api.onrender.com`, update `API_ORIGIN` in Pages **Settings -> Environment variables**.

### 4. Enable Free 6-Hour FX Sync
In GitHub repo -> **Settings -> Secrets and variables -> Actions**, add:
- `NLG_API_BASE_URL` = your live Render URL
- `NLG_CRON_SECRET` = `INTERNAL_CRON_SECRET` from Render

Trigger **Scheduled FX Rate Sync** once manually to seed initial FX snapshots.

## Optional Free Security Upgrade (Recommended for Internal Staff)
Enable **Cloudflare Access** (Zero Trust, free up to 50 users) in front of `nlg-pricing-system.pages.dev` so only approved NLG email addresses can even reach the login screen.

## Known Free-Tier Caveats
- Render Free Web Service sleeps after ~15 min idle (30 to 60s cold start on first request).
- Keep the GitHub repo **private**; never commit `.env` or `*.db`.
