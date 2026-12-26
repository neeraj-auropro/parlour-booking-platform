# Implementation review: CX-003 Open now badge
**Status**: Done
**Branch**: story/CX-003-open-now-badge  ·  **Issue**: #50  ·  **PR**: —

## Plan

### Approach
- A pure `openStatus(now, hours, breaks, blocks)` in `src/home/openNow.ts`. It computes today's open periods in
  parlour time: the day's hours minus the daily break (SET-007) and any blocked time (SET-008, via `blocks.ts`
  `dayClosure` / `timeClosures`, as C-032 requires). It returns open (until when), opens later today (at), or
  closed for today. `statusLabel` gives "Open now · closes 8:00 PM" / "Open now · until 1:30 PM" /
  "Opens at 10:00 AM" / "Closed today" (C-064).
- The home page shows the badge as the prototype's chip, in success, warning or danger colours. It re-reads
  every 30 s, so it flips while the page stays open.
- Data: the home store (CX-001) now also reads the public `blocks` list with one REST call. `index.html` starts
  that call alongside the settings read, so the 2-second budget still holds.

### Files
| File | Change |
|---|---|
| `web-ui/src/home/openNow.ts` | `openStatus`, `statusLabel` |
| `web-ui/src/home/openNow.test.ts` | AC-1 unit table (hours, break, whole-day and time blocks, time zone, malformed data) |
| `web-ui/src/home/HomePage.tsx` | `OpenBadge` |
| `web-ui/src/home/homeData.ts`, `homeStore.ts` | blocks read (REST list), early read as `{ settings, blocks }`, `now` for tests |
| `web-ui/index.html` | early read of the blocks list too |
| `web-ui/src/home/home.test.tsx` | badge on the page; follows the clock; blocks parsing |
| `web-ui/tests/rules/open-now.test.ts` | everyone lists and reads blocks; only the owner writes them |
| `web-ui/e2e/open-now.spec.ts` | on the emulators: Open now, Opens at (time block), Closed today (whole-day block) |
| `web-ui/e2e/home-speed.spec.ts` | two exact URLs now (settings and blocks); the badge counts toward "usable" |
| `web-ui/e2e/evidence.spec.ts` | CX-003 screenshots |

### Data & rules
Reads `settings/parlour` (hours, breaks) and lists `blocks`. Both are public-read and owner-write already
(ACC-006, SET-008); no rule change, pinned by a CX-003 rules test. No writes, no transactions.
"Now" is the phone's clock converted to parlour time. That is display only, because nothing is decided or
stored from it (C-064).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: reads Open now, Opens at or Closed today from the hours, the break and blocks` (+ blocks, time zone, malformed) | unit |
| AC-1 | `AC-1 (CX-003): the home page reads …`, `… follows the clock while the page stays open` | screen |
| AC-1 | `AC-1: everyone can list the blocked dates; only the owner can add or remove one` | rules |
| AC-1 | `AC-1: the home page reads Open now, Opens at or Closed today from the hours, breaks and blocks` | e2e |

### States
The badge belongs to the details area of CX-001: a skeleton while loading, not shown on error (Try again) or
before the parlour is set up.

### Out of scope
Other days' "opens tomorrow"; holiday messages with the block's reason (the booking screens show those).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-21.

## Built
- `openStatus` / `statusLabel` (`src/home/openNow.ts`). It reuses `dayClosure` and `timeClosures` from
  `blocks.ts` (C-032) and `parlourDate` / `dayOf` from `slots.ts`. Minutes are read in Asia/Kolkata.
- `OpenBadge` on the home page, under the hero. It uses the prototype chip with a dot, in the success, warning
  and danger token pairs (all AA, FND-003 V-2), and re-reads every 30 s.
- The home store reads `settings/parlour` and the `blocks` list together. `index.html` starts both reads while
  the app downloads (production only). The speed test now expects exactly those two URLs.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/home/openNow.test.ts` (4 tests: hours and break; whole-day, multi-day and time blocks; parlour time zone; malformed data). Screen `home.test.tsx`: badge on the page (Open now / Closed today with a holiday), follows the clock (13:29 → 13:31 flips to "Opens at 2:30 PM"), blocks read from REST, a failed blocks read rejects. Rules `tests/rules/open-now.test.ts`. e2e `e2e/open-now.spec.ts` on Android and iPhone: Open now · closes 11:59 PM → time block → Opens at 11:58 PM → whole-day block → Closed today | pass |

Seen failing first: the 4 unit tests (no module), the 4 new screen and data tests, and the e2e against
`dev`'s home page ("RED exit=1", badge missing).

## Verified
| Item | Verdict | Evidence |
|---|---|---|
| AC-1 | ✅ | tests above |
| ui: prototype | ✅ | `screenshots/*-1-home.png` (light and dark; taken at 23:04 on a Saturday: "Closed today") |
| ui: states | ✅ | the badge is part of the home details: skeleton while loading; hidden on error or before setup (CX-001 tests) |
| ui: 360 px Android and iPhone | ✅ | e2e on both projects |
| ui: console, layout shift | ✅ | CX-001 AC-1 and V-1 e2e still pass: no console errors, and Book now doesn't move when the details (now with the badge) arrive |
| ui: keyboard and names | ✅ | the badge is text, not a control; axe clean in the screen tests |
| ui: motion, contrast | ✅ | no animation; colours are the success, warning and danger token pairs from the contrast test |
| data: rules | ✅ | no change needed; `open-now.test.ts` pins list, read and write for every identity; rules 40 files / 120 tests |
| data: transactions and timestamps | ✅ | n/a — reads only. "Now" is the phone clock for display only (C-064) |
| data: personal data | ✅ | blocks hold dates and a public reason only |
| process | ✅ | READY at start; branch from `dev`; plan first; `npm run check` 403 tests; build; `generate` no diff; `lint-plan`; `test-tools`; rules; e2e (see Deviations) |

## Deviations
- C-064 (market practice).
- e2e (whole suite under the emulator lock): 144 passed, 4 failed, all on iPhone, in specs this PR doesn't
  touch: hide-service AC-1, packages AC-1 and V-1, and the investigated Windows-WebKit owner-sign-in issue
  (green on CI). The first three each passed when re-run alone under the lock (load flakes).

## Review fixes (PR #125 independent review: nothing must-fix; 4 should-fix)
1. **The e2e no longer depends on the time of day.** The page clock is fixed at 12:00 IST on the test's date
   (`page.clock.setFixedTime`), so 23:58–23:59 and a run across midnight can't change the result.
2. **A failed blocks read hides only the badge.** `blocks` is `null` when the read fails: the details, Call and
   WhatsApp still show, and no badge is guessed (it could wrongly say "Open now" on a holiday). Screen and data
   tests cover this; a mutation that rejects instead fails them.
3. **Gap edge cases are tested.** Unit cases for a block around the break, one overlapping it, one touching it,
   one before opening, one past closing, unsorted blocks, and back-to-front hours. The reviewer's suggested
   `Math.max` guard turned out redundant (gaps are sorted, and those ending before `from` are skipped), so it was
   simplified to `from = g.end`. The nested case passes both ways.
4. **Reads don't grow with old blocks.** Instead of listing every block (past ones are never deleted, and each
   costs a Firestore read on Spark's 50k/day), the home page runs one `:runQuery` for blocks with `to >= today`
   (parlour date). `index.html` sends the same query early. The speed test answers exactly that POST (and its
   CORS preflight) and nothing else.
- Nits done:
  - "Open now · closes 5:00 PM" when nothing opens again later today (a block running to closing time).
  - A stable `now`, so the badge's timer isn't restarted on re-renders.
  - The badge re-reads when the app comes back to the foreground (`visibilitychange`).
- Mutations (each failed a test): old closing rule; blocks failure rejects; wrong query operator; badge shown
  with unknown blocks.
