# QA & Visual Verification Report

## 1. Build & Regression Verification
- **TypeScript + Vite build (`npm run build`):** PASS (`dist/assets/index-BOxHRfYG.js` `291.43 kB` / `91.61 kB` gzip + lazy per-route chunks + bundled `Inter Variable` `.woff2` font files).
- **Backend regression suite (`pytest -v tests/test_core_rules.py`):** **8 / 8 PASSED** (`13.98s`).
- **Mechanical A11y & token audit:**
  - Disallowed font sizes: `0`
  - Thin/light font weights: `0`
  - `vh` / `min-h-screen` / `h-screen`: `0`
  - Off-palette colors (`emerald`/`red`/`amber`/`blue`/`gray`/`zinc`/`stone`/`neutral`/`bg-black/`): `0`
  - Default neutral gray shadows: `0`
  - Nested `<X onClick>` SVGs: `0`
  - Silent `onBlur` setting mutations: `0`
  - Form labels associated: `76 / 76` (`71` explicit `htmlFor`, `5` implicit wrappers)
  - Table header `scope` attributes: `83 / 83` (`100%`)

## 2. Live Headless Edge CDP Visual & Interactive Verification
Tested against local dev stack (`http://127.0.0.1:5173` + local SQLite `nlg_pricing.db`, zero production writes) using headless Microsoft Edge over CDP:
- **Font loading (`document.fonts`):** `['Inter Variable']` confirmed loaded.
- **Console errors:** `0`.
- **Interactive checks verified:**
  - Login flow & redirect to `/`: PASS.
  - `EnquiryComparePage` live multi-carrier comparison (`Jebel Ali, Dubai → Rotterdam`, `CMA-CGM` vs `Maersk`): PASS (`Lowest` badge shown accurately on `Maersk` `USD 4700.00`, `N/Q` legible in `slate-600`, URL params preserved).
  - `SearchableSelect` keyboard navigation (`ArrowDown` x2, `80` port options rendered) & `Escape` dismissal (`0` open): PASS.
  - `RateHistoryPage` Revision Chain modal open & `Escape` dismissal (`0` open): PASS.
  - `AuditAndSettingsPage` Inspect JSON modal open & `Escape` dismissal: PASS.
  - `UsersAdminPage` Admin self-disable test: backend `400` surfaced cleanly in `[role="alert"]` (`"Administrators cannot disable their own account"`).
  - Mobile drawer open & `Escape` dismissal (`0` open): PASS.
- **Responsive horizontal overflow matrix (`scrollWidth <= innerWidth`):**
  - `1440x900` across all 10 routes: **PASS** (`overflow=False`).
  - `1280x800` `/enquiry`: **PASS** (`1280 == 1280`).
  - `1024x768` `/enquiry`: **PASS** (`1024 == 1024`).
  - `768x1024` `/enquiry`: **PASS** (`768 == 768`).
  - `390x844` mobile (`/`, `/enquiry`, `/history`, `/rates/new`, live comparison matrix): **PASS** (`390 == 390`).

## 3. Screenshots Inspected
Initial capture (20 views) + targeted recheck capture (8 views) visually inspected directly via image viewer:
- Desktop: Login, Dashboard, Enquiry (empty, live dropdown, live comparison matrix), Rate History, Revision Chain modal, Rate Entry, Bulk Excel Import, Master Data (Carriers, Ports), FX Rates, Users & Permissions, Self-disable error alert, Audit & Rules, Audit Inspect modal.
- Mobile (`390x844`): Dashboard, Enquiry, Rate History, Rate Entry, Live Comparison Matrix, Open Navigation Drawer.

## 4. Known Limitations (Honest Disclosure)
- Local SQLite dev DB has no uploaded Excel import batches (`0` rows), so the populated Import Preview mapping table was typechecked and built but not screenshot-verified with live rows.
- Local SQLite dev DB lacks the `rate:archive` permission grant present on live Neon Postgres, so the `Archive Rate` modal was verified structurally and via typecheck/build rather than triggered in the local screenshot pass.
- No automated Vitest/Playwright suite exists in `frontend/package.json` yet; CDP scripts ran from session scratch files.
- `api.ts` intentionally still stores the short-lived `access_token` in `localStorage` (changing token storage is outside UI modernization scope and requires a dedicated security review).
- Backend has no admin password-reset endpoint, so password reset UI was intentionally not invented.
- Backend `GET /api/v1/admin/audit-logs` supports `action`, `entity_type`, and `limit` (no server date/actor params), so actor/reason filtering runs client-side over loaded entries.

## 5. Before vs After Weighted Scores (Audit Weighting)
Weights: Hierarchy `15%`, Typography `10%`, Colour `10%`, Layout `15%`, Consistency `15%`, Interaction `10%`, Accessibility `10%`, Responsive `10%`, Coherence `5%`.

| Screen / State | Original | Updated | Delta |
|---|---:|---:|---:|
| LoginPage (`/login`) | `7.80` | **`8.80`** | `+1.00` |
| Layout Shell (Sidebar/Drawer) | `7.22` | **`8.55`** | `+1.33` |
| DashboardPage (`/`) | `7.05` | **`8.45`** | `+1.40` |
| RateEntryPage (`/rates/new`) | `7.00` | **`8.40`** | `+1.40` |
| EnquiryComparePage (`/enquiry`) | `6.73` | **`8.50`** | `+1.77` |
| FxPage (`/fx`) | `6.60` | **`8.15`** | `+1.55` |
| ReferenceMastersTab | `6.35` | **`8.00`** | `+1.65` |
| RateHistoryPage (`/history`) | `6.33` | **`8.25`** | `+1.92` |
| MastersPage (`/masters`) | `6.30` | **`8.25`** | `+1.95` |
| ImportsPage (`/imports`) | `6.25` | **`8.05`** | `+1.80` |
| UsersAdminPage (`/admin/users`) | `6.20` | **`8.15`** | `+1.95` |
| AuditAndSettingsPage (`/admin/audit`) | `6.03` | **`8.15`** | `+2.12` |
| Access Denied (`Protected`) | `6.00` | **`8.00`** | `+2.00` |
| **Mean Overall Score** | **`6.60 / 10`** | **`8.28 / 10`** | **`+1.68`** |

Target (`>= 8.0 / 10`) met honestly with visual, mechanical, and interactive evidence. Remaining gap to `9.0+` is primarily automated E2E/visual-regression testing in CI and populating/screenshot-verifying Import Preview with real carrier XLSX files.
