# Implementation review: CX-003 Open now badge
**Status**: In progress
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
