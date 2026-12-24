# NLG Freight Pricing System: Design System

Source of truth:
- `frontend/src/styles/tokens.css` (Layers 1, 2, 3 CSS custom properties)
- `frontend/tailwind.config.js` (Tailwind v3 RGB channel mapping preserving `/opacity` modifiers)
- `frontend/src/index.css` (base rules, focus rings, utility and component classes)

## 1. Three-Layer Token Architecture
1. **Layer 1 (Primitive):** Raw RGB channels and HEX values (`--nlg-navy-900`..`600`, `--nlg-orange-700`..`brand`, `--nlg-amber-brand`, cool `--nlg-slate-0`..`900`, `--nlg-teal-*`, `--nlg-ochre-*`, `--nlg-crimson-*`, `--nlg-info-*`), radii, shadows, and durations.
2. **Layer 2 (Semantic):** Role-based tokens (`--bg-page`, `--bg-surface`, `--bg-surface-muted`, `--bg-sidebar`, `--text-primary/secondary/muted`, `--action-primary`, `--action-accent-bg/fg`, `--focus-on-light`, `--focus-on-dark`, `--status-ok/warn/err/info-*`).
3. **Layer 3 (Component):** Dimension tokens (`--comp-btn-h-sm: 2rem`, `--comp-btn-h-md: 2.375rem`, `--comp-input-h: 2.375rem`, `--comp-sidebar-w: 15rem`, `--comp-table-px: 0.75rem`, `--comp-table-py: 0.5rem`).

## 2. Verified WCAG 2.1 / 2.2 AA Contrast Palette
| Purpose | Foreground | Background | Ratio | Status |
|---|---|---|---:|---|
| Primary button / Navy heading | `#FFFFFF` / `#132958` | `#132958` / `#FFFFFF` | `14.13:1` | AA / AAA |
| Accent CTA & sidebar Import badge | `#0D1D3E` | `#FF6600` | `5.67:1` | AA |
| Accent CTA hover | `#0D1D3E` | `#F05F00` | `5.02:1` | AA |
| Orange inline text link | `#B34400` | `#FFFFFF` | `5.61:1` | AA |
| Orange link hover | `#A13C00` | `#FFFFFF` | `6.64:1` | AA |
| Amber badge / kicker | `#0D1D3E` / `#FCC302` | `#FCC302` / `#132958` | `10.25:1` / `8.71:1` | AA / AAA |
| Secondary text on canvas | `#475569` | `#F4F6FA` | `7.00:1` | AA / AAA |
| `N/Q` table values on white | `#475569` | `#FFFFFF` | `7.58:1` | AA / AAA |
| Success alert / badge | `#0F5148` | `#E6F2F0` | `8.00:1` | AA / AAA |
| Warning alert / badge | `#764800` | `#FEF6DA` | `7.20:1` | AA / AAA |
| Error alert / badge | `#8A2319` | `#FBECE9` | `7.83:1` | AA / AAA |
| Focus ring on light surfaces | `#132958` | `#FFFFFF` | `14.13:1` | AA / AAA |
| Focus ring inside navy sidebar | `#FF6600` | `#132958` | `4.81:1` | AA |

## 3. Typography
- **Font:** Self-hosted `@fontsource-variable/inter` (`Inter Variable`), confirmed loaded in headless Edge (`document.fonts`).
- **Codes:** `.font-code` (`ui-monospace`, `font-variant-numeric: slashed-zero tabular-nums`) on UN/LOCODEs, SCAC codes, ISO dates, currency pairs, audit actions, permission codes, setting keys, and numeric totals.
- **Locked 5-size scale:**
  - `xs`: `0.75rem` (`12px`, lh `1.35`)
  - `sm`: `0.875rem` (`14px`, lh `1.45`)
  - `base`: `1rem` (`16px`, lh `1.4`)
  - `xl`: `1.25rem` (`20px`, lh `1.25`)
  - `2xl`: `1.625rem` (`26px`, lh `1.15`)

## 4. Layout, Radii, Shadows & Motion
- **Viewport:** `100svh` (`min-h-[100svh]`, `h-[100svh]`, `max-h-[88svh]`) preventing mobile address-bar jumps.
- **Overflow:** `overflow-x: clip` on `html, body` (preserves `position: sticky`). Wide tables use `.table-scroll` (CSS scroll-attached edge fade indicators).
- **Radii:** `4px` badges, `6px` controls/buttons, `8px` cards/modals, `12px` login card.
- **Shadows:** Brand-tinted navy/orange shadows (`shadow-card`, `shadow-elevated`, `shadow-navy`, `shadow-accent`). Zero neutral gray smudges.
- **Motion:** `150ms cubic-bezier(0.22, 1, 0.36, 1)` opacity fades (`.fade-group` with `isolation: isolate`), skeleton pulse (`.skeleton`), respected by `@media (prefers-reduced-motion: reduce)`.
