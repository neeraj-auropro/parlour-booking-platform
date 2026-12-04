# Implementation review: FND-004 Base UI components
**Status**: Done
**Branch**: story/FND-004-ui-kit  ·  **Issue**: #5  ·  **PR**: —

## Plan

### Approach
Nine components in `web-ui/src/ui/`, built only from FND-003 token utilities, matching the
prototype's `#ui-kit` screen (`mocks/personas-prototype.html`): **Button**, **TextField**,
**Select**, **Dialog**, **BottomSheet**, **Toast**, **Skeleton**, **EmptyState**, **ErrorState**.

- Native elements first (`<button>`, `<input>`, `<select>`, labels via `useId`) so keyboard and
  screen readers work without ARIA tricks. Errors use `aria-invalid` + `aria-describedby`.
- **Dialog** (and **BottomSheet**, the same component with sheet styling): `role="dialog"`,
  `aria-modal`, labelled by its title; on open it remembers the focused element and moves focus
  inside; Tab/Shift+Tab wrap inside; Escape and the close button close it; on close focus returns
  to the trigger (V-2). Rendered through a portal into `document.body`.
- **Toast**: `role="status"` live region, auto-dismiss after a duration.
- **Skeleton**: decorative blocks (`aria-hidden`) inside a container with `aria-busy` and a label.
- **EmptyState** / **ErrorState**: heading + text + optional action; ErrorState is `role="alert"`
  with a *Try again* button.
- **Touch targets** (V-1): every interactive element carries `min-h-tap` (and `min-w-tap` for
  icon-only buttons) → `var(--tap)` = 48 px ≥ 44.
- **Motion** (AC-2): transitions use `duration-[var(--motion)]`, which is `0ms` under
  `prefers-reduced-motion` (tokens); animations only through `motion-safe:` variants.

Test tooling: `@testing-library/user-event` 14.6.14, `@testing-library/jest-dom` 8.0.0 (peer
`vitest >=5 <6` ✓, `/vitest` entry ✓), `axe-core` 4.14.1 (`axe.run`), with a Vitest setup file.

### Files
| File | Change |
|---|---|
| `web-ui/src/ui/{Button,TextField,Select,Dialog,Toast,Skeleton,EmptyState,ErrorState}.tsx` | New components (BottomSheet exported from Dialog.tsx) |
| `web-ui/src/ui/index.ts` | Barrel export |
| `web-ui/src/ui/ui.test.tsx` | AC-1, AC-2, V-1, V-2 tests |
| `web-ui/src/test/setup.ts`, `web-ui/src/test/axe.ts` | jest-dom matchers; axe helper (colour-contrast off: jsdom has no layout; contrast is proved by FND-003 V-2) |
| `web-ui/tests/unit/touch-target.test.ts` | V-1: compiled `min-h-tap` resolves to `var(--tap)` and `--tap` ≥ 44 px |
| `web-ui/vite.config.ts` | `setupFiles` |
| `web-ui/package.json`, lockfile | the three test packages, exact |

### Data & rules
None.

### Tests
| ID | Test | Asserts |
|---|---|---|
| AC-1 | per component: `AC-1: <Name> …` (default, focus, disabled, loading, error states as they apply) | accessible name/role; keyboard operation with user-event (Tab focus, Enter/Space, typing, selecting); disabled/loading not activatable and announced (`aria-busy`, `disabled`); error text linked by `aria-describedby` + `aria-invalid`; prototype token classes (e.g. primary = `bg-primary text-primary-ink rounded-round`); **axe finds no violations** |
| AC-2 | `AC-2: transitions follow the motion token and animations are motion-safe only` | every rendered class: `animate-*` only as `motion-safe:animate-*`; any `transition*` comes with `duration-[var(--motion)]`; tokens set `--motion: 0ms` under reduced motion (checked by FND-003 file) |
| V-1 | `V-1: every interactive component has a 48 px minimum touch target` + node test | each button/input/select/close/action carries `min-h-tap`; compiled CSS maps it to `var(--tap)`; `--tap` = 48 px |
| V-2 | `V-2: dialog traps focus and returns it to the trigger` (+ BottomSheet) | focus moves into the dialog; Tab from last wraps to first, Shift+Tab from first wraps to last; Escape closes; focus back on the trigger |

### States
Components themselves implement the loading / empty / error states screens will use.

### Risks
| Risk | Caught by |
|---|---|
| A component unusable by keyboard | user-event tests per component |
| Missing labels / roles | axe + role queries |
| Focus lost after closing a dialog | V-2 |
| Motion ignoring reduced-motion | AC-2 class contract |
| Touch targets shrink | V-1 class + compiled CSS check |

### Out of scope
- Screens and routing → FND-005 and later stories; date/slot pickers → BKG-002

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `7329d4e` | `src/ui/` Button, TextField, Select, Dialog + BottomSheet, Feedback (Toast, Skeleton, EmptyState, ErrorState), barrel; `src/test/setup.ts`, `src/test/axe.ts`; `vite.config.ts` setupFiles; tests `src/ui/ui.test.tsx`, `tests/unit/touch-target.test.ts`, `tests/unit/ui-classes.test.ts`; `index.css` spacing `0`, `above-tabbar`, `skeleton` |

Differences from the plan:
- Toast/Skeleton/EmptyState/ErrorState live together in `src/ui/Feedback.tsx`.
- **Added test** `tests/unit/ui-classes.test.ts` (AC-1, "matches the prototype"): compiles every
  class string in `src/ui/*.tsx` against the token theme. On first run it found four classes that
  silently produced **no CSS** after FND-003's spacing reset — `inset-0`, `px-0`, `bottom-24`,
  `h-16`. Fixed with token-derived spacing in `index.css`: `--spacing-0: 0px`,
  `--spacing-above-tabbar` (= tap + space-6 + space-2 = 88 px, the prototype's toast offset) and
  `--spacing-skeleton` (= tap + space-4 = 64 px, the prototype's skeleton row).
- axe's page-level `region` rule is off for components rendered alone (`axeViolations(node,
  { page: true })` turns it on for screens, FND-005+). Colour contrast is off in jsdom (no
  layout); token contrast is proved by FND-003 V-2.

## Proved

### Failing first (2026-12-04)
```
FAIL  src/ui/ui.test.tsx
Error: Failed to resolve import "./index" from "src/ui/ui.test.tsx". Does the file exist?
```
(the components did not exist). `touch-target.test.ts` guards FND-003's existing `min-h-tap`
mapping, so it passed; proved by mutation (`--tap: 40px` → fails). `ui-classes.test.ts` failed on
first run with `[ 'inset-0', 'px-0', 'bottom-24', 'h-16' ]`, then passed after the fix above.
First full run also failed 3 axe checks on the page-level `region` rule and one count (`8 > 8`);
both were test-side, fixed as described.

### Passing
`npm run check` exit 0 — ESLint clean, Prettier clean, `tsc` clean, `Tests 22 passed (22)`.
`npm run build` exit 0.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| Dialog Tab no longer wraps | 2 failed (V-2 dialog + sheet) |
| Dialog does not return focus | 2 failed |
| Button transition without `duration-[var(--motion)]` | 1 failed (AC-2) |
| Skeleton `animate-pulse` without `motion-safe:` | 1 failed (AC-2) |
| TextField control without `min-h-tap` | 1 failed (V-1) |
| `--tap: 40px` | 2 failed (V-1 node test + …) |
| TextField error not linked (`aria-describedby` removed) | 1 failed (AC-1) |
| `h-skeleton` back to `h-16` | 1 failed (AC-1 classes) |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by named tests | ✅ | 11 `AC-1:` tests (per component: keyboard via user-event, states, roles/names, error linking, prototype token classes, axe clean) + class-generation test; mutations above |
| **AC-2** proved by a named test | ✅ | `AC-2:` motion contract; tokens set `--motion: 0ms` under reduced motion (FND-003); 2 mutations caught |
| **V-1** touch targets ≥ 44 px | ✅ | `V-1:` class test (all 8 interactive elements carry `min-h-tap`) + node test (`min-h-tap` → `var(--tap)`, `--tap` 48 px) |
| **V-2** dialogs trap focus and return it | ✅ | `V-2:` dialog and bottom-sheet tests; 2 mutations caught |
| Standard checks — this story's kind (design system, no screen) | ✅ | No screen; components are exercised in jsdom |
| Works from a clean clone | ✅ | Scaffold AC-1 on the PR (CI `Scaffold tests`) |
| No secrets / personal data | ✅ | gitleaks on commit |
| README/CONTRIBUTING for new commands | ✅ | No new command |
| Issue READY at start | ✅ | `🟢 S0 READY FND-004` |
| Branch name, cut from latest `dev` | ✅ | `story/FND-004-ui-kit` from FND-003's merge |
| Plan before code | ✅ | Standing approval D-007, plan recorded first |
| AC/V tests titled and failed first | ✅ | Above |
| `npm run check` + build pass | ✅ | Above |
| No out-of-scope changes | ✅ | Only `index.css` spacing additions outside `src/ui` (needed by AC-1; recorded) |
| Review `Status: Done` | ✅ | This file |
| PR template, `Closes #5`, CI green | ⏳ | At merge |
| `/review-pr` | ⏳ | At review |

## Deviations
Three token-derived spacing utilities added to `src/styles/index.css` (no new raw values; see
Built). Feedback components grouped in one file.
