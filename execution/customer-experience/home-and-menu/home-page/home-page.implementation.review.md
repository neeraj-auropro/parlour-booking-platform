# Implementation review: CX-001 Home page
**Status**: Done
**Branch**: story/CX-001-home-page  ·  **Issue**: #48  ·  **PR**: —

## Plan

### Approach
- Replace the `Home` placeholder with the prototype `#home` screen, limited to what AC-1 names: a top bar with
  the **parlour name**; the **hero** (area, tagline, "See real free times…", a **hero image**, **Book now** → `/menu`);
  **Call** (`tel:`) and **WhatsApp** (`wa.me`) buttons; an **Hours** card (Mon–Sun, "Closed", the daily break);
  a **Location** card (area and **Get directions** → Google Maps search). Open-now badge, offer, popular services,
  reviews and install banner belong to CX-003, CX-004, CX-002, CX-008 and CX-013.
- Data: `settings/parlour` (`name`, `tagline`, `area`, `whatsapp`, `hours`, `breaks`), already public-read and
  owner-write (ACC-006); read live with `onSnapshot`. Missing or broken fields fall back safely (hours → closed).
- **Speed (AC-1)**: the home screen is in the entry chunk and draws at once; Firebase is loaded with a dynamic
  `import()` after the first paint, so the hero and Book now never wait for it. The name, hours, location and call
  buttons show skeletons until the data arrives (V-1).
- **Hero image**: no Firebase Storage on Spark, so it ships with the app: a small placeholder SVG illustration
  (C-008), sized in CSS so nothing shifts. The real photo replaces this one file.

### Files
| File | Change |
|---|---|
| `web-ui/src/home/homeStore.ts` | `ParlourHome` type, `HomeStore` interface + context, `readHome()` parser, link helpers |
| `web-ui/src/home/homeData.ts` | one Firestore REST read of `settings/parlour` (no Firebase SDK), parser, link helpers |
| `web-ui/src/home/HomePage.tsx` | the screen: loading / empty / error / success |
| `web-ui/index.html` | starts that read while the app downloads (production only) |
| `web-ui/src/home/home.test.tsx` | screen tests (AC-1, V-1, states, axe) |
| `web-ui/src/app/routes.tsx` | index route renders `HomePage` |
| `web-ui/tests/rules/home-page.test.ts` | rules tests: everyone reads, only the owner writes the home details |
| `web-ui/e2e/home.spec.ts`, `home-speed.spec.ts` | e2e on the emulators: content; skeleton while data is held back; 2-second budget on the production build |
| `web-ui/e2e/evidence.spec.ts` | CX-001 screenshots |
| `knowledge/clarification-index.md` | C-048, C-049 (market practice) |

### Data & rules
Reads `settings/parlour` only. No writes, no transactions, no timestamps. No rule change needed (the existing
`allow read: if true` / owner-only write is what the page needs); the rules test pins it for every identity.
The WhatsApp number is the parlour's public business contact (a placeholder), not a customer's personal data.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons` | screen + e2e |
| AC-1 | `AC-1: everyone can read the parlour's home details; only the owner can change them` | rules |
| AC-1 | `AC-1: usable within 2 seconds on a mid-range phone over 4G` — production build, CPU ×4, 150 ms RTT, 1.6 Mbit/s | e2e (Chromium) |
| V-1 | `V-1: skeletons show while the parlour's details load; Book now is there from the first paint` | screen + e2e |

### States
Loading: hero art and Book now, skeletons for name, hero text, contact, hours, location. Error: "Couldn't load the
parlour's details." + Try again; Book now still works. Empty (no settings yet): name "Parlour", "Hours coming soon",
no call buttons. Success: everything.

### Risks
A 4G budget measured against the Vite dev server would be meaningless, so the speed test builds and serves the
production bundle itself. Firebase creeping into the entry chunk would slow the first paint — the speed test catches it.

### Out of scope
CX-002 (popular services/menu), CX-003 (open-now badge), CX-004 (offer), CX-008 (reviews), CX-013 (install banner);
editing name/tagline/area/WhatsApp in the owner screens (no story asks for it yet — values come from the seed).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-18.

### Changes to the plan (made while building; standing approval D-007)
- **No Firebase SDK on the home page.** The first speed run with the SDK-free REST read still measured 2117 ms;
  the read only started after the app's JavaScript had downloaded and run. `index.html` now starts it while the
  app downloads (production only; development reads the emulator from the app) and the page takes it once:
  1595 ms, then 1408 ms. `readSettings` moved out of `firebaseSlotStore.ts` into the pure `readSettings.ts` so the
  home page can parse hours without importing Firebase (same code, two imports updated).
- **Hero image** is an inline SVG drawn in token colours (no file, no request, no layout shift), not an `.svg`
  file: raw colours are forbidden outside `tokens.css` (FND-003 V-1). Three hero tokens (`--hero-from`,
  `--hero-to`, `--on-hero`) were added to `tokens.css` and the prototype together, with contrast pairs in the
  token test (C-048).
- **Speed test** lives in `e2e/home-speed.spec.ts`, run by the Android project only (`testIgnore` for iPhone in
  `playwright.config.ts`): throttling needs Chrome DevTools, which WebKit lacks. No test is skipped.
- Unit tests stub `fetch` to fail (no network in unit tests); older tests that looked for the placeholder
  "Home" heading now look for Book now (shell, owner gate, owner sign-in e2e).

## Built
- `HomePage` (prototype `#home`): name in the top bar; hero with area, tagline, "See real free times…", Book now
  (→ `/menu`) and the flower illustration; Call (`tel:`) and WhatsApp (`wa.me`); Hours (Mon–Sun in 12-hour time,
  Closed, the break); Location (area, Get directions → Google Maps search, C-049).
- States: loading (hero + Book now at once; skeletons for the name and details; the header keeps the skeleton's
  height so nothing moves), error ("Couldn't load the parlour's details." + Try again, Book now still works),
  empty (no settings yet: "Parlour", "Hours coming soon.", no call buttons), success.
- No rule changes: `settings/parlour` is already public-read and owner-write (ACC-006); pinned by a CX-001 rules test.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `src/home/home.test.tsx` "AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons" (+ REST parsing, links, early read); rules `tests/rules/home-page.test.ts` (read: every identity; name/tagline/area/whatsapp changes: owner only); e2e `e2e/home.spec.ts` (Android + iPhone, no console errors, no sideways scroll, Book now → menu); e2e `e2e/home-speed.spec.ts` "AC-1: usable within 2 seconds on a mid-range phone over 4G" — production build, CPU ×4, 150 ms RTT, 1.6 Mbit/s: **1408–1595 ms** in three runs | pass |
| V-1 | screen "V-1: skeletons show while the parlour details load; Book now is there from the first paint"; e2e "V-1: … the page is never blank" (data held back: skeletons and Book now shown; a MutationObserver sees no frame of `<main>` without Book now; Book now does not move when the data arrives) | pass |

**Seen failing first**: the 7 screen/data tests failed before the implementation (placeholder page, stubbed
`homeData.ts`); the 3 home e2e tests failed against the placeholder home page (routes reverted, Android:
3 failed); the first speed run failed at 2117 ms and passed after the early read.
The rules test pins existing rules (no rule change): with `settings/parlour` writable by anyone it fails.

**Mutations** (each failed a test, then restored): page blank while loading; no details skeleton; raw `tel:`
number; early read reused; break dropped; 24-hour times; missing document treated as an error; settings writable
by anyone (rules).

## Verified
| Item | Verdict | Evidence |
|---|---|---|
| AC-1 | ✅ | tests above (screen, rules, e2e, speed) |
| V-1 | ✅ | screen + e2e above |
| ui: matches the prototype `#home` | ✅ | `screenshots/*-1-home.*` (Android ones saved as JPEG to stay under the 500 KB hook); the parts of `#home` owned by other stories are absent by design (C-048) |
| ui: loading, empty, error, success | ✅ | screenshots `-2-loading`, `-3-error`, `-1-home`; empty and error in `home.test.tsx` |
| ui: 360 px Android and iPhone | ✅ | e2e on both projects; no sideways scroll asserted |
| ui: no console errors, no layout shift | ✅ | AC-1 e2e collects console errors/warnings (none); V-1 e2e asserts Book now's box is unchanged when the data arrives |
| ui: keyboard, names, focus | ✅ | every control is a native link with a name (axe in all screen states); Book now on the hero has a white focus ring (`focus-visible:outline-on-hero`), the rest use the global ring |
| ui: reduced motion, contrast | ✅ | only motion is the skeleton shimmer (`motion-safe:`); hero token pairs added to the FND-003 contrast test (white on both gradient ends ≥ 4.5, Book now text) |
| data: rules in the same PR | ✅ | no rule needed changing; `tests/rules/home-page.test.ts` pins them |
| data: rules for every identity | ✅ | rules suite: 35 files / 104 tests, the new file included |
| data: transactions | ✅ | n/a — the page only reads |
| data: server timestamps | ✅ | n/a — no writes, no clock use |
| data: no personal data public | ✅ | `settings/parlour` holds only the parlour's own business details (placeholders); `parlour-data.test.ts` keeps personal keys out |
| process: READY | ✅ | `check-deps --story CX-001` → `🟢 S4 READY CX-001 home-page` |
| process: branch from latest dev | ✅ | `git switch -c story/CX-001-home-page origin/dev` at `da5df3d` |
| process: plan before code | ✅ | Plan section; standing approval D-007 |
| process: tests named by ID, seen failing | ✅ | see Proved |
| process: check, build, rules | ✅ | `npm run check`: 35 files / 294 tests pass; build ok (entry 108.8 kB gzip, no Firebase); `npm run test:rules` pass |
| process: scope | ✅ | out-of-story parts left to CX-002/003/004/008/013; extras (tokens, `readSettings` move, test updates) recorded above |

## Deviations
- C-048, C-049 (market practice).
- Locally, `owner-sign-in.spec.ts` "stays signed in after reloading" fails on iPhone with WebKit's "Send failed
  since rewinding of the data stream failed" — the same known local flake recorded in BKG-006; that test never
  renders the home page. CI is the judge.

## Review fixes (PR #116 independent review: nothing must-fix; 4 should-fix, 5 nits)
1. **Speed test checks the exact URL** (should-fix 1, done): the route answers only the exact
   `settings/parlour?key=…` URL and returns 404 for anything else, and the test asserts the page made exactly
   that one read. Mutation: a wrong path in `index.html`'s early read makes the speed test fail.
2. **No hero shift with real values** (should-fix 2, done): the tagline always takes two lines of space
   (`h-hero-title`, `line-clamp-2`) and the area one (`truncate`). New e2e
   "V-1: a long name, tagline and area load without moving Book now or overflowing the header" sets long values
   in the emulator. It failed on the previous page (Book now moved) and passes now.
3. **Long names** (should-fix 3, done differently): `min-h-skeleton` would let the header grow after loading and
   move the hero, which goes against V-1. Instead the name is clamped to two lines (`line-clamp-2`), which fit
   the fixed 64 px header (2 × 20 px × 1.5). The same e2e checks the name stays inside the header.
4. **2-second budget on CI** (should-fix 4, no change): CI measured **1118 ms** (App checks run for this PR),
   faster than this machine (1408–1917 ms while other sessions share it). The 2000 ms threshold is unchanged.
- Nits done: the error state greets "Welcome" instead of showing the placeholder name; an early read is used
  only within 10 s of page load (`takeEarlyRead`, unit-tested), so a later visit reads afresh; the WhatsApp
  link is named "Chat on WhatsApp (opens WhatsApp)".
- Nits declined: an inline-script CSP hash (no CSP exists; to add with one); the iPhone `testIgnore` for the
  speed test and the public business number are stated in the PR.

Full suite before push: `npm run check` 35 files / 295 tests; build OK; `generate` no diff; `lint-plan` OK;
`test-tools` OK; rules 35 files / 104 tests; full e2e 124 passed. The 5 failures were rerun: the 2 home tests
failed on the test's own locator bug (fixed) and pass; iPhone hold-slot and pending-requests pass on rerun
(flaky locally, files not touched here); iPhone owner-sign-in AC-1 is the known local WebKit flake (green on CI).

## Merged with dev after NTF-001 (#115), 2026-12-19
- Conflicts were only `mocks/developer-board.html` (regenerated) and `knowledge/clarification-index.md` (both
  sides added rows: C-048/049 and C-050/051, all kept).
- The customer layout now has NTF-001's bell row above `<main>`. It is lazy-loaded, so the entry chunk still has
  no Firebase. With the bell downloading Firebase alongside, the home page was usable after **1591 ms**.
  Screenshots retaken.
- Full suite on the merged tree: `npm run check` 312 tests; build; `generate` no diff; `lint-plan`; `test-tools`;
  rules 36 files / 114 tests; e2e 129 passed, 4 failed. All 4 failures are on iPhone (WebKit), in specs this PR
  does not touch, and none renders the home page: double-booking AC-1, hide-service AC-1, pending-requests AC-1,
  and the known owner-sign-in WebKit flake (side-session note `windows-webkit-owner-sign-in-flake.md`). A rerun
  of the first three was queued but could not get the shared emulator lock before the push deadline. CI (Linux)
  is the judge.
