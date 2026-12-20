# Open Decisions, Reconciliation Items & Residual Risks

This application was built end-to-end with **reversible configurable defaults** (`system_settings` and DB metadata) because the 27 open business rules, hosting specs, master-data reconciliations, and real carrier Excel spreadsheets were not finalized before build.

**Do NOT go live with production pricing staff until the items below are confirmed by NLG management.**

## 1. Master Data Reconciliation (Seeded Verbatim with `is_verified = false`)
Review and verify in **Master Data** (deactivate duplicates and map them as aliases; never hard-delete):
- **Carriers (38 seeded):**
  - `Sino trans` vs `Sinotrans` (probable duplicate)
  - `Global Feeder Shipping` vs `GFS` (probable acronym duplicate)
  - Spelling checks: `Pacific Internation Line (PIL)`, `Mesina`, `SM Liine`, `Good Rich`, `Ever Green`
  - `Hamburg SUD` (verify whether still tracked independently from Maersk)
- **Ports (80 seeded):**
  - `Singapore` vs `Port of Singapore` (duplicate)
  - `Guangzhou` vs `Guangzhou Harbor` (duplicate/variant)
  - Spelling checks: `Khor Fa Khan` (`Khor Fakkan`), `Abhu Dhabi Port` (`Abu Dhabi`), `Moresby` (`Port Moresby`)
  - Inland/ICD & combined complexes: `Brussels`, `Birmingham`, `Antwerp-Bruges` vs `Zee Brugge`, `Thames Port` vs `London`, `Port of Lagos / Apapa` (vs Tin Can Island), `New York/New Jersey`

## 2. Unconfirmed Business Rules (`system_settings` Defaults Currently Active)
| Setting / Schema Field | Current Default `[ASSUMED]` | Action Needed |
|---|---|---|
| `charge_types.default_basis` | `UNKNOWN` (`total_status = UNSPECIFIED_BASIS`) | Set exact basis (`PER_CONTAINER`, `PER_TEU`, `PER_BL`, etc.) per charge type (`OR-01`). |
| `pricing_mode` | `ITEMIZED` default; supports `ALL_IN_LUMPSUM`, `ITEMIZED_PLUS_LUMPSUM` | Confirm Lumpsum rule (`OR-02`). |
| `DEFAULT_WEIGHT_UNIT` | `MT` (selectable per rate) | Confirm standard weight unit (`OR-03`). |
| `free_time_*` | Supports combined, demurrage, detention, notes | Confirm mandatory free-time fields (`OR-04`). |
| `DEFAULT_ENTRY_CURRENCY` | `USD` | Confirm default vs blank required (`OR-05`). |
| `REQUIRE_REVISION_APPROVAL` | `false` (direct publish) | Flip to `true` if maker-checker approval is required (`OR-07`). |
| `GENERAL_EMP_SEE_AUDIT_META` | `false` (masked for General Employees) | Confirm staff-name/reason visibility (`OR-08`, `OR-23`). |
| `IMPORT_COMMIT_MODE` | `PARTIAL_VALID_ONLY` | Confirm vs `ALL_OR_NOTHING` (`OR-09`). |
| `OVERLAP_POLICY` | `WARN_ALLOW` | Confirm vs `REJECT` (`OR-11`). |
| `ENABLE_DRAFT_RATES` | `true` | Confirm draft visibility (`OR-12`). |
| `DEFAULT_AS_OF_MODE` | `VALIDITY_WINDOW` (user toggleable) | Confirm default historical lookup rule (`OR-17`). |
| `FX_AED_USD_MODE` | `MARKET_BLENDED` (Frankfurter v2 currently returns `3.6725`) | Confirm vs `FIXED_PEG_3_6725` (`OR-19`). |
| `FX_STALE_AFTER_HOURS` | `36` | Adjust for weekends/holidays (`OR-22`). |
| `BUSINESS_TIMEZONE` | `Asia/Dubai` | Confirm NLG operational timezone (`OR-27`). |

## 3. High-Priority Missing Asset Risks
1. **Real carrier Excel rate sheets not supplied:** The import engine supports configurable `FLAT_ROW` and `EQUIPMENT_MATRIX` layouts, custom header rows, saved carrier profiles, and alias resolution. However, exotic real-world carrier quirks (merged multi-level headers, footnote validity parsing, embedded surcharges like `"USD 50/TEU"`, legacy binary `.xls` files) have **not** been tested against NLG's actual carrier spreadsheets. Test 3 to 5 real sheets in staging before production rollout.
2. **Low-resolution JPEG logos only:** Supplied Naver Line JPEGs (`348x89 px` and `539x118 px`) are kept at `<= 1.15 in` wide in PDFs to avoid pixelation. Replace with transparent vector SVG / 300 DPI PNG when available.
3. **Environment verification gap on local machine:** Docker and PostgreSQL 16 were not installed on the build host. Automated tests, Alembic `upgrade head`, live Frankfurter v2 sync, and Vite production build were verified directly against SQLite + Python 3.14 + Node 26. Run `docker compose up --build` and `deploy/postgres_triggers.sql` in a staging PostgreSQL 16 environment before cutover.
