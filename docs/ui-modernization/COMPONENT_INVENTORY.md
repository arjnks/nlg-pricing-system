# Component Inventory

## Shared UI Primitives (`frontend/src/components/ui/`)
| Component | Purpose | Accessibility & States |
|---|---|---|
| `Alert.tsx` | Inline status messages (`ok`, `warn`, `err`, `info`) | `role="alert"` (`assertive`) for errors; `role="status" aria-live="polite"` for success/warn/info; optional dismiss button |
| `Toast.tsx` | Transient success/info notifications (`ToastProvider`, `useToast`) | Auto-dismisses in 4s (`aria-live="polite"`); never used for critical API errors |
| `Modal.tsx` | Accessible dialog primitive | `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, Escape close, Tab/Shift+Tab focus trap, body scroll lock, focus restoration, backdrop dismiss |
| `ConfirmDialog.tsx` | Destructive/deliberate action confirmation built on `Modal` | `danger` and `primary` tones, loading/disabled states |
| `PageHeader.tsx` | Standardized page heading, description, optional breadcrumbs, and action slot | Semantic `<header>`, `<nav aria-label="Breadcrumb">`, `aria-current="page"` |
| `Pagination.tsx` | Client-side pagination bar | Page size selector (`min-w-[4.5rem] pr-6`), tabular counters, accessible prev/next buttons |
| `States.tsx` | `LoadingState`, `EmptyState`, `ErrorState`, `ErrorBoundary` | Skeleton shimmer (`role="status"`), retry CTA (`role="alert"`), top-level crash recovery |
| `StatusBadge.tsx` | Semantic status pills mapped to business statuses | Explicit text + tuned palette tokens + `.font-code` |

## Domain / Utility Components (`frontend/src/components/` & `src/lib/`)
| File | Purpose | Key Features |
|---|---|---|
| `SearchableSelect.tsx` | Combobox dropdown used across POL/POD, Carrier, Load Port Agent | `role="combobox"`/`listbox`/`option`, `aria-expanded`/`controls`/`activedescendant`, `ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Escape`, sibling clear `<button aria-label="Clear selection">`, viewport-aware flip-up positioning, optional `onCreateCustom` for combined master/manual Load Port Agent |
| `MiddleTruncate.tsx` | Middle truncation preserving filename extensions/versions | Tooltip `title` with full filename |
| `Layout.tsx` | Responsive desktop sidebar (`data-theme-surface="navy"`) + mobile drawer | Escape close, body scroll lock, focus restoration, outset active indicator, accessible orange `Import` badge |
| `ReferenceMastersTab.tsx` | CRUD panels for Equipment, Charge Types, Commodities, Rate Categories, Currencies | Per-action busy locks, `aria-label` on inline inputs, `StatusBadge` |
| `src/lib/mastersCache.tsx` | In-memory cache for carriers, ports, agents, and reference masters | Invalidated automatically via `invalidateAll()` on any `MastersPage` mutation |
| `src/lib/format.ts` | Local ISO date helper, plain-language expiry/effective urgency labels, middle-filename split | Avoids UTC off-by-one dates and color-only urgency |

## CSS Component Classes (`frontend/src/index.css`)
- Buttons: `.btn-primary`, `.btn-secondary`, `.btn-accent` (`#0D1D3E` on `#FF6600`), `.btn-danger`, `.btn-sm` (all `shrink-0 whitespace-nowrap`).
- Inputs: `.input-field` (`h-[38px]`, focus ring `brand-navy/20`, disabled surface).
- Links: `.link-action`, `.link-accent` (`#B34400`, hover `#A13C00`), `.link-danger`, `.link-success`.
- Table scroll: `.table-scroll` (CSS scroll-attached edge fade shadow).
