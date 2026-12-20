# NLG Freight Pricing System — Internal User Guide

## Roles & Access
- **General Employee (Read-Only):** Dashboard (basic), Freight Enquiry, Carrier Comparison, Rate History, Excel/PDF Comparison Exports, Master Data (view), FX Rates (view). Cannot add, edit, revise, import, or delete records.
- **Pricing Department:** Everything above plus Manual Rate Entry, Drafts, Rate Revisions, and full revision audit metadata. **Bulk Excel Import is NOT granted by default**; an Administrator must explicitly enable `rate:import` per employee.
- **Administrator:** Full access including Master Data management, FX Manual Overrides, FX Sync trigger, User & RBAC management, Audit Log viewer, and System Settings.

## Common Workflows

### 1. Port-to-Port Enquiry & Carrier Comparison
1. Open **Enquiry & Compare**.
2. Select **POL** and **POD** using the searchable dropdowns (shared Port Master).
3. Optionally filter by Equipment Type, Commodity, Rate Category, or set a historical date.
4. Choose **Historical Lookup Mode**:
   - *Validity Window:* latest published revision covering the selected date.
   - *Transaction Time:* exact version known to NLG at end-of-day on that date.
5. Optionally select a **Comparison Currency** (`USD`, `AED`, `EUR`, `INR`). Original values always remain displayed above converted values.
6. Read **N/Q** as *Not Quoted* (distinct from `0.00`). Check the `total_status` badge (`COMPLETE`, `UNSPECIFIED_BASIS`, `PARTIAL_MISSING_CHARGES`, `MIXED_CURRENCY`, `MIXED_BASIS`).
7. Click **Export Excel** or **Export PDF** for internal comparison reports.

### 2. Daily Rate Entry & Revision
1. Open **Rate Entry**.
2. Select Carrier, POL, POD, Equipment, Rate Category, Commodity, Currency, and Validity Period.
3. Enter Basic Freight and applicable surcharges. Leave unquoted surcharges **blank** (do not enter `0` unless explicitly included at zero).
4. Publish immediately or save as Draft (if enabled in System Settings).
5. To change an existing rate, open **Rate History**, click **Revise**, update charges/dates, enter a mandatory **Reason for Revision**, and publish. The previous version stays permanently preserved.

### 3. Bulk Excel Import (Authorized Users Only)
1. Open **Bulk Excel Import** and download the **Standard Template** if preparing rates manually.
2. Upload `.xlsx` file (optionally choose an existing carrier profile or force a carrier).
3. Inspect the validation preview: **VALID**, **WARNING_DUPLICATE**, or **ERROR** (with row-level details).
4. For carrier-specific layouts (including equipment-matrix sheets where `20'`, `40'`, `40' HC` are columns), expand **Adjust Column Mapping**, set Header Row #, Layout Mode, map columns, optionally enter a **Profile Name** to save for future uploads, and click **Re-Apply Mapping**.
5. Choose Commit Mode (`PARTIAL_VALID_ONLY` or `ALL_OR_NOTHING`), review **Error Report (.xlsx)** if needed, then click **Confirm Import** or **Cancel**.

### 4. Multi-Currency & Overrides
- FX rates sync automatically from Frankfurter v2 every 6 hours via the worker container.
- Historical comparisons always use the FX snapshot matching the historical date (falling back to the prior business day on weekends/holidays).
- If the external API fails, existing snapshots remain usable and a **STALE** banner warns employees.
- Administrators can add audited manual overrides on **FX Rates** with a mandatory reason.
