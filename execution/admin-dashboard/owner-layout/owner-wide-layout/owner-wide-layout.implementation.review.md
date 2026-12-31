# Implementation review: ADM-006 Owner screens use the wider space on tablet and laptop
**Status**: Done
**Branch**: story/ADM-006-owner-wide-layout  ·  **Issue**: #170  ·  **PR**: #171

## Plan

**Approved** by the parent session ("Parlour booking platform setup") on 2026-12-31, under standing approval D-007:
"Use the saved plan as the approved plan (I approve it; record that, dated 31 Dec, in the review file)". The plan was
prepared on 2026-12-30 from dev 93bfe48 and the ADM-004 diff, and re-checked against dev on 2026-12-31. Where the
"Corrections" section below differs from the earlier sections, the corrections apply.

### Approach

**One breakpoint, CSS only (V-3).** From 768 px ("wide"), the owner area turns into a two-column app shell:
- a **side navigation** on the left;
- the **content** beside it, up to a readable maximum width.

Below 768 px nothing changes (AC-4).

**How the switch works:**
- Tailwind variants (`wide:`) built from one token; no JavaScript reads the window width (no `matchMedia`, no resize
  listeners). So the first paint is already right and nothing shifts while loading.
- The phone styles stay exactly as they are. Every change is an added `wide:` class.

**One navigation element.** The owner `TabBar` stays the same `<nav aria-label="Owner">` with the same NavLinks:
- **On phones:** the fixed bottom bar it is today.
- **At `wide`:** the same element is restyled as a sticky left column, vertical, full height.
- **Why one element:**
  - no second "Owner" landmark (a duplicate would confuse screen readers and break `getByRole('navigation', { name: 'Owner' })`);
  - `aria-current="page"` keeps working through NavLink;
  - all the existing phone tests and e2e specs keep passing untouched.

**Customer screens are not touched (V-2).** `TabBar` gets an optional `side` prop. Only `OwnerLayout` passes it, so
the customer layout's markup and classes are the same, byte for byte.

**Readable maximum width.**
- A new token `--owner-max: 1200px` sets the width of the owner content column next to the nav.
- At 1280 the content is about 1280 − nav (≈ 224) − gutters, so it fills the space; on larger monitors it stops at
  1200 and stays left-aligned beside the nav.
- `--content-max: 400px` stays for phones and for **dialogs** (V-5 is already true: `Dialog` uses `max-w-content`;
  a test proves it stays ≤ 400 px and centred at 1280).

**Lists (AC-3)**, again with `wide:` classes only:
- **Card lists** flow into two columns at 768 and three at 1280 where cards are short. The second steps (1280) use a
  second token-based variant (`xwide:` at 1200 px) only if a list needs three columns. Otherwise two columns
  everywhere wide, so one breakpoint stays the rule.
  - *Decision to record (C-next):* two columns at all wide widths, three only for review and offer cards. If that
    needs a second breakpoint, drop it and keep two.
- **Rows** (today, customers, history, earnings' top services) put their details side by side (time | name and
  services | price | chip) instead of stacking.
- **Action buttons** (Confirm, Decline, Suggest another time, Done, No-show) keep `min-h-tap` (48 px ≥ 44) and their
  grid, and never shrink below their label.

**Fixed and sticky elements that assume the bottom bar:**
- **Toast** (`ui/Feedback.tsx`): `fixed inset-x-4 bottom-above-tabbar`. On wide owner screens it moves to the bottom
  of the content column (`wide:bottom-5`). The Toast is shared, so it takes a prop from the owner tree, or the owner
  layout sets a CSS variable `--tabbar-space` that the toast and `scroll-padding-bottom` read.
  - **Preferred: the CSS variable.** A layout-level variable keeps every screen untouched:
    `--above-tabbar` is defined on `:root` as today; `[data-area=owner-area]` overrides it at `wide` to
    `var(--space-5)`.
- **`html { scroll-padding-bottom }`** uses the same variable.
- **Sticky selection bars** (`MenuPage` and `SlotsPage`: `sticky bottom-above-tabbar`) are customer screens: untouched.

### Layout design

```
phone (< 768)                      wide (≥ 768)
┌──────────────┐                   ┌────────────┬─────────────────────────────────────┐
│        🔔    │                   │ Parlour    │                               🔔    │
│ Today · …    │                   │            │ Today · Tue 30 Dec                  │
│ [stats]      │                   │ ▸ Today    │ [stat] [stat] [stat] [stat]         │
│ [card]       │                   │   Requests │ ┌──────────┐ ┌──────────┐           │
│ [card]       │                   │   Calendar │ │ card     │ │ card     │           │
│              │                   │   Settings │ └──────────┘ └──────────┘           │
├──────────────┤                   │            │                                     │
│Today Req Cal…│ ← fixed bottom    │ (sticky,   │  content: max-w-owner, px-6         │
└──────────────┘                   │  full h)   │                                     │
                                   └────────────┴─────────────────────────────────────┘
```

**Side navigation (wide):**
- **Shape:** `sticky top-0 h-dvh w-nav` (≈ 14rem from tokens: `--nav-w: calc(var(--tap) * 4.5)`, no raw px in
  components), `border-r border-line bg-surface`, `flex-col gap-1 p-3`.
- **Links:** each link is `min-h-tap px-4 rounded-control`, left-aligned text. The current page gets
  `bg-primary-soft text-primary font-semibold` (AA in both themes, checked by axe); others are `text-ink`.
- **Header:** the parlour name or "Owner" at the top. Use the existing placeholder name (C-008). If none fits, no
  header: the links alone, and nothing new to translate in LNG-003.
- **Focus:** the global `:focus-visible` outline, visible on `surface`.
- **Tab order:** DOM order is nav, then content. On phones the nav comes after `<main>` in the DOM today. Moving it
  before `<main>` would change phone tab order, so **keep the DOM order** and place the nav on the left with CSS grid
  (`wide:grid wide:grid-cols-[var(--nav-w)_1fr]`, nav `wide:col-start-1 wide:row-start-1`). Phone tab order stays
  identical.
  - Keyboard (V-4) follows the DOM, so at `wide` focus reaches the main content before the nav. That is acceptable
    (WCAG 2.4.3 needs a meaningful order, not visual), but **record it as a decision**. Alternative: put the nav first
    and accept the phone change. Choose: keep the DOM order (AC-4 "exactly as before").

**Bell header:** stays at the top right of the content column (`wide:px-6`).

**Content column:** `wide:max-w-owner wide:px-6 wide:pb-5` (no `pb-above-tabbar`), with `min-w-0` so long names never
force a sideways scroll.

### Files

| File | Change |
|---|---|
| `mocks/personas-prototype.html` | **V-6, first commit:** owner screens at ≥ 768 px: `#app[data-area=owner]` widens to the owner max, `.tabbar[aria-label=Owner]` becomes a left column, and card lists go into two columns. `render()` sets `app.dataset.area` for `owner-*` routes. Customer routes unchanged |
| `web-ui/src/styles/tokens.css` | `--owner-max: 1200px`, `--nav-w: calc(var(--tap) * 4.5)`; a comment naming the one breakpoint (768 px) |
| `web-ui/src/styles/index.css` | `@theme`: `--breakpoint-*: initial; --breakpoint-wide: 48rem` (Tailwind needs a literal; it equals the token, and a unit test asserts both say 768). `--container-owner: var(--owner-max)`, `--spacing-nav: var(--nav-w)`. `--spacing-above-tabbar` reads `var(--above-tabbar)`, which `[data-area=owner-area]` sets to `var(--space-5)` at `wide`, and `scroll-padding-bottom` uses it too |
| `web-ui/src/app/TabBar.tsx` | Optional `side?: boolean`. When set, adds the `wide:` classes that turn the bar into the side column (and resets `fixed inset-x-0 bottom-0`, `max-w-content`, `flex-1` items). Without it the output is unchanged |
| `web-ui/src/owner/OwnerLayout.tsx` | `wide:` grid shell; `<TabBar side …>`; content `wide:max-w-owner wide:px-6 wide:pb-5 min-w-0` |
| `web-ui/src/ui/Feedback.tsx` | Nothing if the CSS-variable route works (the toast already uses `bottom-above-tabbar`) |
| `web-ui/src/owner/requests/OwnerRequests.tsx` | `<ul>` gets `wide:grid wide:grid-cols-2 wide:items-start`; actions keep their grid |
| `web-ui/src/owner/today/OwnerToday.tsx` | stats `wide:grid-cols-4`; appointments `wide:grid wide:grid-cols-2` (cards) |
| `web-ui/src/owner/calendar/OwnerCalendar.tsx` | day cards `wide:grid wide:grid-cols-2`, with 7 columns only if the prototype says so (rows are too wide for 7 at 768) |
| `web-ui/src/owner/customers/OwnerCustomers.tsx` | rows `wide:grid wide:grid-cols-[1fr_auto_auto]` (name and phone, visits, last visit) |
| `web-ui/src/owner/customers/OwnerCustomer.tsx` (ADM-004) | header and history side by side (`wide:grid-cols-[1fr_2fr]`); history rows date, services and price on one line |
| `web-ui/src/owner/services/OwnerServices.tsx` | each category's `<ul>` `wide:grid-cols-2`; the add form stays `max-w-content` |
| `web-ui/src/owner/packages/OwnerPackages.tsx` | cards `wide:grid-cols-2`; form `max-w-content` |
| `web-ui/src/owner/offers/OwnerOffers.tsx` | running and ended lists `wide:grid-cols-2` |
| `web-ui/src/owner/reviews/OwnerReviews.tsx` | review cards `wide:grid-cols-2` |
| `web-ui/src/owner/earnings/OwnerEarnings.tsx` | totals `wide:grid-cols-3` (already 3), top services `wide:grid-cols-2` |
| Settings hub, hours, days off, rules, categories, breaks, booking | forms keep `max-w-content` (a 1200 px wide form is worse); left-aligned in the content column |
| `web-ui/playwright.config.ts` | **V-1:** `tablet` (Chromium, 768×1024, `hasTouch`) and `laptop` (Desktop Chrome, 1280×800), defined exactly as the LNG-001 plan so whichever merges second only extends `testMatch`. `testMatch: OWNER_SPECS` (an exported list of owner specs); `android` and `iphone` unchanged |
| `web-ui/e2e/owner-specs.ts` (new) | the list of owner spec files (one source for the config and the V-1 test) |
| `web-ui/e2e/owner-wide.spec.ts` (new) | AC-1…AC-3, V-4, V-5 at tablet and laptop (and AC-4 at 360) |
| `web-ui/e2e/customer-wide.spec.ts` (new) | V-2: customer routes at 768 and 1280: `toHaveScreenshot` against baselines taken from dev **before** the change (committed first) |
| `web-ui/src/owner/layout.test.tsx` (new) | unit tests below |
| `web-ui/tests/unit/playwright-projects.test.ts` (new, or extend LNG-001's) | V-1 |
| `knowledge/clarification-index.md` | C-next (take the next free number at push time; C-090 and C-091 are claimed) |

Owner e2e specs that would run on tablet and laptop (V-1), 28 today plus ADM-004's `customer-history.spec.ts`:
approve-reviews, blocks, booking-rules, breaks, categories, customer-list, customer-history, earnings-summary,
edit-service, hide-service, hours, mark-done, mark-read (owner part), offers, owner-calendar, owner-sign-in,
owner-sign-out, owner-today, packages, pending-requests, request-rules, reschedule (owner part), services,
set-capacity, suggest-time, and evidence (skipped without EVIDENCE_DIR).
- Specs that mix customer and owner steps (leave-review, mark-done, reschedule, suggest-time, double-booking): run
  them **only if** their owner steps are the point. Otherwise list them as phone-only with a reason in
  `owner-specs.ts`.
- **CI time risk:** two more projects for about 26 specs adds roughly 8–10 min to App checks. Mention it in the PR.

### Data & rules

None. No reads, writes or rules change. It is layout only.

### Tests (tests first, each seen failing)

| ID | File | Title starts | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `owner/layout.test.tsx` | `AC-1: at 768 px and wider the owner nav is a side column with the same destinations` | `OwnerLayout` renders one `navigation` named Owner with links Today, Requests, Calendar, Settings, current `aria-current="page"`, and the nav carries the `wide:` side classes (class contract, since jsdom has no layout) | unit |
| AC-1 | `e2e/owner-wide.spec.ts` | `AC-1: …` | tablet and laptop, for every owner tab route: the nav's box is on the left (x≈0, height ≈ viewport), the bottom bar's box is not at the bottom, the current link has `aria-current`, and clicking each link navigates | e2e (tablet, laptop) |
| AC-2 | `e2e/owner-wide.spec.ts` | `AC-2: …` | laptop: main content width > 400 and ≤ owner max; `document.documentElement.scrollWidth <= innerWidth` on every owner route; no element's right edge past the viewport | e2e |
| AC-3 | `e2e/owner-wide.spec.ts` | `AC-3: …` | seeded requests, today and customers: on tablet and laptop at least two cards share a row (equal `y`, different `x`), or a row's details sit side by side; Confirm, Decline, Suggest, Done and No-show boxes are ≥ 44×44 and inside the viewport | e2e |
| AC-3 | `owner/layout.test.tsx` | `AC-3: lists flow into columns on wide screens` | each listed screen's list element has its `wide:grid-cols-*` class (class contract) | unit |
| AC-4 | `owner/layout.test.tsx` | `AC-4: below 768 px the owner layout is exactly as before` | snapshot of `OwnerLayout` and `TabBar` markup without the `wide:` classes equals the current output, and the customer `TabBar` output has no `wide:` class at all | unit |
| AC-4 | existing phone specs | — | all owner specs on android and iphone unchanged and green | e2e |
| V-1 | `tests/unit/playwright-projects.test.ts` | `V-1: …` | the config has `tablet` 768×1024 and `laptop` 1280×800; their `testMatch` equals `OWNER_SPECS`; no customer-only spec is in it; android and iphone unchanged | unit |
| V-2 | `e2e/customer-wide.spec.ts` | `V-2: …` | home, menu, gallery, my bookings and sign-in at 768 and 1280: `toHaveScreenshot` matches baselines committed **before** the layout change (first commit) | e2e (Chromium) |
| V-3 | `owner/layout.test.tsx` | `V-3: …` | no `matchMedia`, `innerWidth` or `resize` in `src/` (grep test), no raw `px` in `className` strings under `src/owner` and `src/app/TabBar.tsx`, and the `@theme` breakpoint equals the token comment (768) | unit |
| V-4 | `e2e/owner-wide.spec.ts` | `V-4: …` | laptop: Tab reaches each nav link with a visible outline (computed `outline-style` ≠ none), Enter navigates, `aria-current="page"` moves, every link ≥ 44×44; axe on the page in light and dark | e2e |
| V-5 | `e2e/owner-wide.spec.ts` | `V-5: …` | laptop: open Decline (reason) and Suggest another time: the dialog panel ≤ 400 px wide and horizontally centred (\|left − (vw − right)\| ≤ 2) | e2e |
| V-6 | prototype | `V-6: …` | in the review: a screenshot of the prototype's owner screens at 1280 px; the prototype commit comes before the screen commits (git log order) | review evidence |

**Mutation checks:**
- drop `side` on the owner TabBar, so the bottom bar shows at laptop width (AC-1 e2e fails);
- remove `wide:max-w-owner` (AC-2 fails);
- remove a list's `wide:grid-cols-2` (AC-3 fails);
- add `wide:` to the customer TabBar (V-2 and AC-4 fail);
- give the Dialog `wide:max-w-owner` (V-5 fails).

### States

**Loading, empty, error and success** are the same components as now, only laid out wider:
- skeletons span the content column;
- empty and error boxes stay at their natural width (`max-w-content`) so a one-line message isn't stretched.

**Evidence:**
- each owner tab at 360, 768 and 1280, light and dark;
- one loading, one empty and one error at 1280;
- a dialog at 1280;
- customer home at 768 and 1280, before and after.

### Risks

| Risk | Caught by |
|---|---|
| The phone layout changes by accident | AC-4 unit snapshot; every phone e2e spec |
| A customer screen picks up a `wide:` class | V-2 screenshot compare; AC-4 test on the customer TabBar |
| The toast or scroll padding still reserves the bottom-bar space on wide screens (a gap) | e2e: toast box within 48 px of the bottom at laptop |
| Long customer names or Telugu later overflow wide rows | `min-w-0` and `truncate` where rows go side by side; AC-2 no sideways scroll; LNG-003 re-checks Telugu at these sizes |
| Tablet and laptop projects make CI slower or flakier | the list kept to owner specs; `workers: 1` as today; mention it in the PR |
| LNG-001 adds projects with the same names | identical definitions; the second PR merges `testMatch` lists (V-1 note) |
| Tailwind breakpoint literal drifts from the token | V-3 unit test compares them |

### Out of scope

- **Customer screens:** unchanged (the person, 2026-12-29).
- **Translating owner text:** LNG-003, after this.
- **New owner features, or changing what a screen shows:** layout only.
- **Landscape phone layouts below 768 px:** unchanged by AC-4.

### Decisions to record at push time (next free C-number after C-091)

1. One breakpoint, 768 px (`wide`); readable maximum width 1200 px for owner content.
2. Lists: two columns at all wide widths (three only if it needs no second breakpoint); forms, empty and error boxes,
   and dialogs stay the phone width (400 px).
3. Keep the DOM order (content before nav) so phones are unchanged; the nav shows on the left by CSS grid.
4. Side nav: text links in a left column, the current page highlighted with the soft primary colour; no new text
   (nothing for LNG-003 to add).
5. Owner specs with customer steps that stay phone-only are listed with a reason in `e2e/owner-specs.ts`.

### Order of work

1. `/pick-story ADM-006` (done 2026-12-31, issue #170).
2. Plan recorded here; approved (below).
3. **Commit 1:** V-2 customer baselines at 768 and 1280, taken from unchanged code.
4. **Commit 2:** the prototype wide owner layout (V-6), with screenshots.
5. **Tests first:** unit AC-1, AC-3, AC-4, V-1, V-3 and the e2e spec. Watch them fail.
6. Tokens, `TabBar side`, `OwnerLayout`, Playwright projects, then each list screen.
7. Mutation checks.
8. Evidence at 360, 768 and 1280.
9. **Before pushing:**
   - local quick checks;
   - in one slot: ADM-006's specs plus the owner specs I touched, on android, iphone, tablet and laptop;
   - then push.
10. `/raise-pr`, independent review, the Reviewer record. Tick the CI box when it is green; don't merge.

---

#### Corrections after re-checking dev (2026-12-31, dev 1bd5b38; unchanged at 27b181a for these files)

**Dev changes since 93bfe48 that touch this plan:**
- **#146:** `CustomerLayout` takes `children` (the hydrate fallback). Customer screens are still not touched, so there
  is no conflict. The owner route's `hydrateFallbackElement` is a bare Skeleton; leave it (out of scope).
- **#166 branding.json:** rewrites only index.html, the manifest and icon.svg, never tokens.css. No conflict.
- No dev change to OwnerLayout, TabBar, Dialog, Feedback, index.css, tokens.css or playwright.config.ts.

**Corrections to the plan** (each one is a decision to record with the others):
1. **V-2 without pixel baselines in CI.** The repo has no `toHaveScreenshot`. Windows baselines get a `-win32` name, so
   they would be missing on CI's Linux, and fonts render differently there anyway.
   - **Automated guard:** `e2e/customer-wide.spec.ts` checks the geometry and that no class contains `wide:`, and the
     unit test checks the customer TabBar markup is unchanged.
   - **Before and after pixels:** local PNGs from dev (before) and from the branch (after), compared in the review
     evidence only, never in CI.
2. **Hook.** `data-area="owner-area"` already sits on about 10 page sections. Add `data-shell="owner"` to the
   OwnerLayout root and select on that.
3. **Bottom-bar space.** `--spacing-above-tabbar` is in `@theme inline` and `html { scroll-padding-bottom }` reads it,
   but `html` is above the owner tree, so:
   - tokens.css: `--above-tabbar: calc(var(--tap) + var(--space-6) + var(--space-2) + env(safe-area-inset-bottom))`;
   - theme: `--spacing-above-tabbar: var(--above-tabbar)`;
   - html scroll-padding reads `var(--above-tabbar)`;
   - `@media (width >= 48rem) { :root:has([data-shell=owner]) { --above-tabbar: var(--space-5) } }`. One rule moves
     the toast and the scroll padding, and Feedback.tsx is untouched.
4. **V-3 grep.** `matchMedia('(display-mode: standalone)')` is legitimate (install.ts, pushBackend.ts). Forbid
   `innerWidth`, `outerWidth`, `'resize'` and `matchMedia(` with `width` only.

## Built

- **One breakpoint (V-3):** `wide:` = 48rem, named `--wide: 768px` in `tokens.css`; Tailwind's other default breakpoints are
  removed (`--breakpoint-*: initial`), except `sm:` (40rem), which customer screens already use (review finding 1). New tokens: `--owner-max: 1200px`, `--nav-w`, `--owner-rows`, `--above-tabbar`.
  Nothing reads the window width.
- **`TabBar side`:** the owner passes `side`, so from 768 px the same `<nav aria-label="Owner">` becomes a sticky,
  full-height left column with the links stacked; the current page gets the soft primary background. Customers don't
  pass it, so their tab bar markup is byte-for-byte as before (unit snapshot).
- **`OwnerLayout`:** `data-shell="owner"` and, from 768 px, a grid `[nav | content]` with rows `auto 1fr`. The bell and
  `<main>` sit in column 2, up to 1200 px. The nav stays after `<main>` in the DOM, so phone tab order is unchanged (C-092).
- **Bottom-bar space:** one unlayered rule, `@media (width >= 48rem) { :root:has([data-shell='owner']) { --above-tabbar:
  var(--space-5) } }`, so wide owner screens keep no room for a tab bar they don't have (scroll padding 168 → 104 px).
  Nothing on the owner screens uses the shared floating `Toast` (Requests shows its own inline message), so
  `Feedback.tsx` is untouched.
- **Lists (AC-3), `wide:grid wide:grid-cols-2 wide:items-start`:** requests, today (stats four across), week calendar
  (day cards), customers, a customer's history, services (per category), packages, offers (running and ended), reviews,
  and earnings' top services. Action buttons keep `min-h-tap`.
- **Playwright (V-1):** `tablet` (768×1024, touch) and `laptop` (1280×800) run `OWNER_SPECS` plus `WIDE_ONLY`
  (`e2e/owner-specs.ts`), defined as in LNG-001's plan. Four specs that open owner screens stay phone-only, each with
  its reason. The phones ignore `WIDE_ONLY`.
- **Prototype (V-6):** `mocks/personas-prototype.html` got the wide owner layout in its own commit (5ac6c6f), before
  any screen code (19d995a).
- **Decisions:** C-092 (market practice).

**Found and fixed while verifying:**
- The first version put the `--above-tabbar` override inside `@layer base`. `tokens.css` is unlayered, and unlayered
  CSS always wins, so the override did nothing. The e2e scroll-padding test caught it (168 px), and the rule moved out
  of the layer.
- The laptop screenshots showed a large gap under the bell: the full-height nav spans both grid rows, which stretched
  the bell's row. Fixed with the explicit row template `--owner-rows: auto 1fr`. AC-2 now also asserts the content
  starts under the bell (`main.y < 120`).

**Not done, left as is:** the shared `EmptyState` centres its text across the content column on wide owner screens
instead of staying 400 px (plan: "empty boxes stay their natural width"). It is shared with customer screens, and V-2
forbids touching those, so it was left. It reads fine (screenshot `android-dark-tablet-requests.png`).

## Verified

| Item | Evidence |
|---|---|
| AC-1 | `src/owner/layout.test.tsx` AC-1 (one Owner nav, four links, `aria-current`, side classes); `e2e/owner-wide.spec.ts` AC-1 on tablet and laptop (nav on the left at full height, content beside it, every link navigates and is marked). Mutations caught: no `side`, no `wide:h-dvh`. |
| AC-2 | `layout.test.tsx` AC-2; `owner-wide.spec.ts` AC-2: seven owner routes at 768 and 1280, main width > 400 and ≤ 1200, starts under the bell, no sideways scroll. Mutation caught: no `wide:max-w-owner`. |
| AC-3 | `tests/unit/wide-layout.test.ts` AC-3 (all ten list screens have `wide:grid-cols-*`); `owner-wide.spec.ts` AC-3: two request cards and two of today's appointments side by side; Confirm, Decline, Suggest another time, Mark done and No-show ≥ 44×44 and inside the screen. Mutation caught: requests list without columns. |
| AC-4 | `layout.test.tsx` AC-4: the owner markup without its `wide:` additions equals the snapshot taken from the unchanged code; the touched owner specs pass on android and iphone (run 2); screenshots `*-phone-*`. Mutation caught: a phone class changed. |
| V-1 | `wide-layout.test.ts` V-1: projects and sizes, `testMatch` = `OWNER_SPECS` + `WIDE_ONLY`, every listed file exists, every spec that opens `/owner` is listed (or phone-only with a reason), phones unchanged. Ten touched owner specs passed on tablet and laptop (run 2). |
| V-2 | `e2e/customer-wide.spec.ts` (home, menu, gallery, bookings, Me at 768 and 1280: 400 px centred column, bottom Main bar, no `wide:` class); `layout.test.tsx` customer TabBar snapshot (mutation caught). Screenshots `v2-*-before.png` (unchanged code, run 1) and `v2-*-after.png` (run 2): 7 of 10 byte-identical. Menu at 768 and 1280 and gallery at 1280 differ only in data that run 2's own service and package specs added ("Bridal trial", "Glow duo"); the layout is identical. |
| V-3 | `wide-layout.test.ts` V-3: the owner breakpoint is `wide` = 48rem, `--wide: 768px` named (plus customer `sm:` kept); compiled CSS has `@media (width >= 48rem)` and no `md:`/`lg:`; every breakpoint used in `src/` exists and owner code uses only `wide:`; the unlayered owner rule exists; no `innerWidth`, `outerWidth`, `'resize'` or width `matchMedia` in `src/`; no raw px in owner and TabBar classes; `tokens.test.ts` V-1 (no arbitrary values except `var(--…)`). Mutations caught: a second breakpoint, the owner rule. |
| V-4 | `owner-wide.spec.ts` V-4 on tablet and laptop: Tab reaches the nav link (after the content, C-092), focus outline visible, Enter navigates, `aria-current` moves, links ≥ 44×44, axe on the nav finds nothing in light and dark. |
| V-5 | `owner-wide.spec.ts` V-5: the Decline dialog is ≤ 400 px and centred at 768 and 1280 (already true from `Dialog`'s `max-w-content`; this test guards it). |
| V-6 | Prototype commit 5ac6c6f before the screen commit 19d995a; `screenshots/prototype-*-{360,768,1280}.png`. |
| ui: prototype | `screenshots/android-{light,dark}-{phone,tablet,laptop}-{today,requests,calendar,customers,services}.png` match the prototype's wide owner layout |
| ui: states | Loading, empty, error and success are the same components laid out wider; the empty state at wide in `android-dark-tablet-requests.png` (see "Not done" above) |
| ui: 360 px Android + iPhone, light + dark | Touched owner specs on both phones (run 2); phone screenshots in both themes (android) and iphone phone shots |
| ui: console, layout shift | CSS only, so the first paint is already wide (no width read, no shift); console-error checks in the specs that make them |
| ui: keyboard, names, contrast | V-4; nav named "Owner"; current page `aria-current="page"`; token colours (AA checked by axe in light and dark) |
| data | None: layout only, no reads, writes or rules changed |
| process | READY at start (`check-deps` 🟢 S5 READY ADM-006); issue #170 created to the generator's format (none existed); branch from dev 27b181a; plan approved by the parent session on 2026-12-31 (D-007); unit and e2e tests seen failing first (run 1: owner-wide failed on the unchanged code, customer-wide and V-5 passed as guards); mutations below; quick checks below |

**Mutation checks (unit, each restored after):** no `side` on the owner TabBar; no `wide:max-w-owner`; requests list
without columns; a `wide:` class on the customer TabBar; a second breakpoint; the owner override rule lost; a phone
class changed; nav not full height. All 8 make a test fail. In e2e, the layer bug above was a real case the
scroll-padding test caught.

**Local checks, 1 Jan 2027:**
- `npm run check` (VITEST_MAX_WORKERS=2): 93 files, **783 tests passed**; lint and types clean. After the review fixes: **784 passed**, build:check, generate no diff, lint-plan passed; owner-wide 12/12 on tablet and laptop.
- `npm run build:check`: built. The plain `npm run build` refuses, as designed, without a production Firebase config
  (go-live P3).
- `python tools/run.py generate`: no diff. `lint-plan`: passed (69 stories).
- **e2e, slot 1, one at a time:**
  - run 1 (unchanged code): owner-wide failed as expected; customer-wide and V-5 passed;
  - run 2: ten touched owner specs plus the wide specs on android, iphone, tablet and laptop, 109 passed. The failures
    were the layer bug and an AC-3 wait in my own test (both fixed), plus iPhone `owner-sign-in` AC-1;
  - run 4: owner-wide on tablet and laptop and the evidence, 14 passed, 0 failed.
- **iPhone `owner-sign-in` AC-1 fails locally on dev too:** 3 out of 3 with `--repeat-each=3` on this branch, and 3 out
  of 3 with dev's `src/` checked out. WebKit logs "Failed to load resource: Send failed since rewinding of the data
  stream failed". A local WebKit problem that already existed, not this change; CI (Linux) runs it as before.

## Reviewer record

Independent review (a separate agent that read the story, this review and the diff, but not my reasoning), 1 Jan 2027.
Verdict: findings, one blocker. Fixed (tests first, seen failing):

1. **Blocker, fixed.** `--breakpoint-*: initial` also removed Tailwind's `sm:`, which customer screens use
   (`BookingStatus.tsx` `sm:grid-cols-2` and `sm:col-span-2`, `ConfirmPage.tsx` `sm:grid-cols-4`). At 640 px and
   wider, booking status buttons would have gone from two columns to one, and the confirm grid from 4 across to 2,
   breaking V-2. My test even asserted `sm:` was gone, and `customer-wide.spec.ts` doesn't visit those pages.
   - **Fix:** `--breakpoint-sm: 40rem` is kept.
   - **New test:** `V-2 / V-3: every breakpoint variant used in src exists, and owner code and TabBar use only wide:`.
     It failed with `['sm']` before the fix.
   - C-092 updated.
2. **Should-fix, fixed.** AC-2 visited `/owner/services`, which is not a route. The not-found `h1` satisfied the
   heading wait. The path is now `/owner/settings/services`, and the test asserts the not-found heading is absent.
3. **Should-fix, answered with evidence.** Two columns at 768 px are about 246 px each.
   - AC-3 already checks every action button is ≥ 44×44 and inside the screen at 768.
   - `inTwoColumns` now also asserts each track is ≥ 220 px.
   - A tablet screenshot with seeded request cards was added (`owner-requests-cards-tablet.png`).
   - At 768 the "Suggest another time" label wraps onto two lines inside its full-width button. It stays readable
     and the target grows, so it was accepted.
   - C-092 keeps two columns.
4. **Should-fix, fixed.** AC-3 depended on an empty emulator. Seeded names are now unique ("Wide Sneha" and so on),
   and the check reads the list's computed `grid-template-columns` (two tracks) instead of comparing two cards'
   positions.
5. **Nit, not changed.** The shared toast spans the laptop width. No owner screen uses the shared `Toast`, and changing
   `Feedback.tsx` would touch customer screens (V-2).
6. **Nit, noted above ("Not done").** `EmptyState` isn't phone width on wide screens. It is shared with customers (V-2).
7. **Nit, fixed.** `wide:bottom-auto` added to the side nav.

**Checked and found fine by the reviewer:**
- grid placement and sticky behaviour;
- class precedence;
- the unlayered override;
- the phone markup;
- the customer TabBar, byte-for-byte;
- the calendar wrapper;
- the V-1 config and the phone-only reasons;
- V-4 and V-5;
- the generated board;
- no secrets or personal data.

## Final state

Pushed as `story/ADM-006-owner-wide-layout`, PR #171 into dev (`Closes #170`).
