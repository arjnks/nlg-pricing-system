# NLG Freight Pricing System: Design Direction

## Chosen Visual Direction
**Modern Freight Operations Console (Primary) + Refined Maritime Enterprise (Secondary)**

Combines the precision, high density, and workflow speed of a freight pricing desk console with the calm, restrained maritime navy/orange/slate identity established by Naver Line.

## Why This Direction
- Internal freight-pricing employees spend hours scanning POL/POD routes, carrier charges, validity windows, and revision chains. Decoration slows comparison down; clear hierarchy and tabular alignment accelerate decisions.
- Existing Naver Line brand assets (`#132958` navy, `#FF6600` orange, `#FCC302` amber) naturally anchor an authoritative maritime operations console without trendy consumer SaaS palettes or dark-mode gimmicks.
- Preserves high operational density (`9/10`) while eliminating the "vibe-coded" tells flagged in the initial audit (inconsistent ad hoc classes, failing orange contrast, missing `htmlFor`/`scope`, nested interactive SVGs, silent `onBlur` mutations).

## Design Dials
| Dial | Target | Implementation |
|---|---:|---|
| Information density | 9/10 | Compact `38px` controls, `px-3 py-2` operational tables, 2-row spacious forms where dense grids truncated text |
| Data hierarchy | 9/10 | Locked 5-size scale (`12/14/16/20/26px`), bold primary identifiers, monospace slashed-zero codes, muted secondary notes |
| Visual decoration | 2/10 | Subtle radial ambient backdrop on `/login` and 6-stop eased orange header blend only; zero filler graphics |
| Motion intensity | 2/10 | `150ms` opacity-only modal/drawer fades, `150ms` color hovers, `prefers-reduced-motion` override |
| Card complexity | 2/10 | Flat single-border cards with navy-tinted shadows; zero bento gimmicks or unnecessary nested card stacks |
| Brand expression | 5/10 | Navy sidebar, Naver Line header/banner assets, accessible orange CTA (`#0D1D3E` ink on `#FF6600`) |
| Media prominence | 1/10 | Supplied corporate logos on Login and Sidebar/Mobile header only |
| Navigation clarity | 9/10 | Fixed `240px` desktop sidebar, responsive mobile drawer, outset active pill with orange bar, breadcrumbs on subflows |
| Operational efficiency | 9/10 | URL filter persistence, `Save & Add Another Equipment`, in-memory masters cache, client-side sorting/pagination |

## Scope Boundaries Preserved
Strictly internal freight pricing management, enquiry, comparison, historical reference, bulk Excel import, FX snapshots, master data, and administration. No customer-facing quotation, portal, CRM, or billing workflows added.
