# Implementation review: BKG-001 Choose services and see the total
**Status**: Done
**Branch**: story/BKG-001-choose-services  ·  **Issue**: #28  ·  **PR**: #99

## Plan

### Approach
- **Screen** `/menu` (prototype `#menu`), its own lazy chunk: category chips (All + each category), services by
  category as toggle rows (tick, name, minutes, price), then "Bridal & festival packages". A sticky bar shows
  "N selected", "₹850 · 1 hr 15 min" (or "Pick at least one") and "Pick a time" (→ `/book/slots`, unavailable
  until something is picked). Tapping a selected row removes it.
- **Live data (V-1)**: categories, services and packages are watched live (`onSnapshot`); the selection keeps
  only ids, and totals are recomputed from the current data on every change. A selected service that is hidden or
  removed drops out with a notice; a price change shows at once.
- **What can be picked**: only `bookableServices()` (C-023) and packages that `packageView()` shows (C-027).
  Packages are selectable as one item at the package price and their total time (market practice; C-034).
- **Selection survives moving between steps**: ids kept in `sessionStorage` (`parlour.selection`), wrapped in
  try/catch; the page works without it. BKG-002/003 read it via `src/booking/selection.ts`.

### Data & rules
Reads `categories`, `services`, `packages` (public). No writes, no rule changes.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Facial ₹800 60 min + Threading ₹50 15 min → ₹850 and 1 hr 15 min, and either can be removed` | unit (totals + screen) + e2e |
| V-1 | `V-1: totals come from current service data, not values cached when the page loaded` | unit (screen) + e2e |

### States
Skeleton; load error + retry; empty ("No services yet"); notice when a picked item is no longer offered.

### Out of scope
Picking a time (BKG-002); requesting (BKG-003); the home page (CX-001).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the person's 2026-12-11 instruction to decide by
market practice.

## Built
- `src/booking/MenuPage.tsx` (route `/menu`, lazy chunk): chips, services by category, packages, sticky
  "Your selection" bar with count, total and "Pick a time"; notice when a picked item stops being offered.
- `src/booking/selection.ts`: `readSelection` / `writeSelection` (sessionStorage, ids only, safe when blocked),
  `selectionTotals` (live prices; only bookable services and shown packages; dropped items named), `rupees`.
- `menuStore.ts` / `firebaseMenuStore.ts`: live categories, services and packages.
- `src/app/shell.test.tsx` now checks the tab bar on a placeholder tab (the menu loads data now).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/selection.test.ts` and `src/booking/menu.test.tsx` "AC-1: Facial ₹800 60 min + Threading ₹50 15 min → ₹850 and 1 hr 15 min, and either can be removed" (+ packages, chips); e2e `e2e/menu.spec.ts` (same title, seeded prices set to 800/50; Pick a time → /book/slots; selection kept on Back) | pass |
| V-1 | unit (both files) "V-1: totals come from current service data, not values cached when the page loaded" (price change and hidden service while open → total follows, item dropped with notice); e2e V-1 (owner price change while the page is open → total updates without reload) | pass |

Tests failed before the implementation (modules missing). **Mutations** (each failed a test): hidden services
still counted; first snapshot cached; selected item cannot be removed; package time ignored; selection not kept;
no drop notice.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#menu` | `screenshots/` menu, two selected, one category; light/dark; Android/iPhone |
| ui: states / a11y | skeleton, load error + retry, empty, drop notice; toggle rows with `aria-pressed`; axe on the page |
| data | public reads only; no writes; no rule changes |
| process: checks | `npm run check` 196 tests, lint/format/typecheck clean; build ok; menu e2e pass on android and iphone |

## Deviations
- **C-034 (market practice)**: packages can be picked like a service (one item at the package price and its
  services' total time), as salon apps do; the selection lives in the browser session (ids only), so it survives
  moving between booking steps but not closing the browser.

## Review fixes (PR #99 review: nothing must-fix)
- **Never counted twice (C-034)**: picking a package takes off services it already includes (with a notice); a
  service already inside a picked package is not added ("… is already included in Glow."); `selectionTotals`
  never counts such a service twice.
- **A chosen category that disappears** falls back to All instead of a blank page.
- **Items not offered right now** stop counting with a notice shown once; their ids stay, so an item the owner
  shows again moments later (mid-edit) counts again. The screen reads the selection from one source (state).
- **"Pick a time"** is not a real link until something is picked (no "open in new tab" bypass); tested.
- **Focus not hidden** behind the sticky bar: `scroll-padding-bottom` on `html` (WCAG 2.4.11).
- Tests: skeleton test added; the empty-state test renamed. No rules test: no rules changed (reads only).
- Mutations on the fixes (each failed a test): category fallback; service inside package added; package keeps
  covered services; totals double count; disabled "Pick a time" a link; notice repeated on every update.
