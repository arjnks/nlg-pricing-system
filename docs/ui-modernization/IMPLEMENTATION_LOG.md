# Implementation Log

All improvements implemented directly inside `frontend/` without modifying backend contracts, database schema, pricing calculations, FX conversion formulas, or authentication semantics.

## P0: Accessibility & Failure Safety
- **A11Y-01 & A11Y-02:** Replaced failing white-on-orange (`.btn-accent`, `IMPORT` badge) with `#0D1D3E` on `#FF6600` (`5.67:1`). Replaced `text-brand-orangeDark` links (`3.88:1`) with `.link-accent` (`#B34400`, `5.61:1`, hover `#A13C00` `6.64:1`). Switched global light-surface `:focus-visible` ring to `#132958` (`14.13:1`) and kept `#FF6600` (`4.81:1`) strictly inside `[data-theme-surface="navy"]`. Updated `N/Q` and secondary text on canvas to `slate-600` (`>= 7.00:1`).
- **A11Y-03 & A11Y-04:** Rebuilt `SearchableSelect.tsx` with valid sibling clear button, full ARIA combobox/listbox/option semantics, `ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Escape`, flip-up positioning, and optional `onCreateCustom`.
- **A11Y-05:** Associated all `76` `<label>` elements (`71` explicit `htmlFor`, `5` implicit wrappers). Added `Entry From` / `Entry To` labels in `RateHistoryPage.tsx`.
- **A11Y-06:** Created shared accessible `Modal.tsx` and `ConfirmDialog.tsx`; applied to Archive Rate, Revision Chain, Audit Inspect, Import Confirm/Cancel, Master Deactivate, FX Override, User Disable, and Revoke Import. Added Escape dismissal, scroll lock, and focus return to mobile drawer in `Layout.tsx`.
- **A11Y-08 & A11Y-09:** Added `scope="col"` / `scope="row"` to all `83` `<th>` tags (`100%`). Added `role="alert"` / `role="status" aria-live` across `Alert.tsx`, `Toast.tsx`, `States.tsx`, and `App.tsx`.
- **ERR-01 & ERR-02:** Wrapped every unprotected async `apiRequest()` call in `try/catch` with visible error alerts. Fixed `RateHistoryPage.tsx` draft-publish error bug (now renders in `.alert-err`, never `.alert-ok`).
- **UX-02:** Fixed `/admin/audit` route guard to preserve exact OR rule (`anyOf={['audit:read', 'settings:manage']}`). Upgraded Access Denied view with `Back to Dashboard` and `Open Enquiry` actions.

## P1: Structural Design Modernization
- Installed and bundled self-hosted `@fontsource-variable/inter`.
- Created 3-layer CSS variable token system (`src/styles/tokens.css`) mapped through RGB channels in `tailwind.config.js`.
- Built shared `ui/` primitives (`Alert`, `Toast`, `Modal`, `ConfirmDialog`, `PageHeader`, `Pagination`, `States`, `StatusBadge`).
- Added route code-splitting (`React.lazy` + `Suspense`) and top-level `ErrorBoundary` in `App.tsx`.
- Added client-side pagination on `RateHistoryPage`, `MastersPage`, `ImportsPage`, `FxPage`, and `AuditAndSettingsPage`.
- Added column sorting on `RateHistoryPage` (`entry_date`, `carrier`, `price`, `expiry_date`).

## P2: Workflow Improvements
- **URL state:** Added `useSearchParams` sync and reload restoration to `EnquiryComparePage` and `RateHistoryPage`, plus `?tab=` deep-linking on `MastersPage`.
- **Inline master editing:** Added real inline Edit (backed by existing `PATCH` endpoints) for Carriers, Ports, and Load Port Agents in `MastersPage.tsx` + `invalidateAll()` cache refresh.
- **Safer System Rules:** Replaced silent `onBlur` persistence in `AuditAndSettingsPage` with controlled inputs, `Unsaved` badge, type validation, and explicit `Save` / `Reset` buttons.
- **Rate History financial display:** Fixed `ALL_IN_LUMPSUM` rows showing `N/Q` in `Basic / All-In` column; now displays `LUMPSUM` amount labeled `All-In Lumpsum`.
- **Lowest comparable rate:** Added subtle `Lowest` badge in `EnquiryComparePage` computed strictly within identical `(equipment_type.id, commodity.id, currency, total_status)` groups with >=2 valid quotes.
- **Multi-equipment workflow:** Added `Save & Add Another Equipment` on `RateEntryPage` (preserves shared route/validity/agent context while clearing only `equipmentId` and `charges`). Normal `Publish Rate` still clears the entire form blank.
- **Combined Load Port Agent:** Unified master dropdown + manual fallback inside a single `SearchableSelect` using `onCreateCustom`.
- **Bulk Excel Import:** Added 3-step progress strip, drag-and-drop upload zone stating `20 MB` limit (verified in `backend/app/core/config.py:24`), row status filter chips (`All / Valid / Duplicates / Errors`), visible mapping toggle panel, and confirm dialogs for both Import and Cancel.
- **Audit Inspect Modal:** Added formatted `before_state` / `after_state` JSON viewer in `AuditAndSettingsPage`.
- **FX stale banner & validation:** Surfaced `latest.status.is_stale` warning on `FxPage`, blocked `base === target` overrides client-side, and added confirmation dialog before applying manual overrides.
- **Masters cache:** Added `MastersCacheProvider` in `src/lib/mastersCache.tsx` eliminating redundant master fetches across route switches.

## P3: Visual Polish & Screenshot-Driven Fixes
- Added `.table-scroll` edge-fade scroll affordances for wide tables on mobile.
- Renamed technical labels (`Users & RBAC` → `Users & Permissions`, `Audit & Settings` → `Audit & Rules`, `system_settings` → `System Rules`, `VALIDITY_WINDOW` → `Rate Validity (latest rev)`, `TRANSACTION_TIME` → `Recorded At (as known)`).
- Added password show/hide toggles on `LoginPage` and `UsersAdminPage`, authenticated redirect off `/login`, and clickable KPI cards on `DashboardPage`.
- Fixed 5 defects discovered during headless Edge screenshot critique:
  1. `AdminPage.tsx` `System Rules`: snapped `[input] [Save]` onto a single horizontal row (`sm:flex-nowrap`).
  2. `AdminPage.tsx` `Add Employee Account`: converted cramped 6-col row into balanced 2-row form (zero truncated placeholder text).
  3. `Pagination.tsx`: widened `Rows` select (`min-w-[4.5rem] pr-6`) to prevent chevron crowding.
  4. `MastersPage.tsx`: forced `flex-nowrap` on carrier `ACTIVE` + `UNVERIFIED` badges so both sit on one line.
  5. `RateEntryPage.tsx`: spanned `Lumpsum (Auto, USD)` across 2 columns (`lg:col-span-2`) to align edge-to-edge with row 1.
  6. `SearchableSelect.tsx`: increased right padding to `pr-16` when clearable to prevent text touching the `×` button.
