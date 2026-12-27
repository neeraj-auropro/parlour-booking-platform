# Implementation review: ADM-001 Today's appointments
**Status**: In progress
**Branch**: story/ADM-001-today-view  ·  **Issue**: #61  ·  **PR**: —

## Plan

Approved under standing approval D-007 (parent session, 2026-12-27).

### Approach
- **`/owner` (the Today tab) replaces its placeholder** with prototype `#owner-today`. Top to bottom:
  - heading "Today · Sun 27 Dec";
  - **pending requests with Confirm and Decline** (AC-1; the prototype only shows a banner linking to Requests, and
    the AC is the contract, see C-076);
  - two stat cards, "Booked today" and "Expected" (₹);
  - **today's confirmed appointments in time order**. Each row shows the time, the customer's name, the services
    and a status chip, and opens `/owner/booking/:id` (BKG-010: Done / No-show there).
- **Pending requests reuse BKG-006/007/008 as they are.** `OwnerRequests` gets an `embedded` mode for Today:
  - an `h2` "Waiting for your answer" instead of the page `h1`;
  - only requests still Requested and not expired;
  - nothing at all when there are none;
  - the same cards, Confirm, Decline (dialog) and Suggest, so there is one tested code path. Confirming moves
    the booking into today's list live.
- **Today's list** comes from a new `TodayStore`: a live query `bookings where date == today(parlour) and status in
  [confirmed, done, no-show]`, with each customer's name from `customers/{uid}` (as `firebaseRequestStore`). It is
  sorted by `start`; done and no-show stay in the list with their chip, so the day reads as it went (C-076).
- **"Expected"** is the sum of `totalPrice` of today's confirmed and done bookings (no-shows excluded).
- **Tablets and laptops (C-013):** a single column up to `max-w-content` (the owner layout already centres it). The
  list rows are links, at least `min-h-tap`.
- The links to Earnings, Customers and Reviews in the prototype are left out: those screens are other stories and
  don't exist yet.

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/today/todayStore.ts` (new) | `TodayAppointment`, `TodayStore`, context, `todayTotals` (pure) |
| `web-ui/src/owner/today/firebaseTodayStore.ts` (new) | live query and customer names |
| `web-ui/src/owner/today/OwnerToday.tsx` (new) | the screen |
| `web-ui/src/owner/today/today.test.tsx` (new) | unit tests (in-memory stores) |
| `web-ui/src/owner/requests/OwnerRequests.tsx` | `embedded` prop |
| `web-ui/src/owner/pages.tsx` | `OwnerToday` from `today/` |
| `web-ui/tests/rules/today.test.ts` (new) | the owner may list today's bookings; a customer may not list others' |
| `web-ui/e2e/owner-today.spec.ts` (new) | AC-1 on both phones against the emulators |
| `knowledge/clarification-index.md` | C-076 |

### Data & rules
- Reads `bookings` (owner list; the rules already allow it, `isOwner()`) and `customers/{uid}` (the owner reads
  them already, as in BKG-006).
- No new writes: Confirm and Decline are BKG-007/008's transactions as they are.
- No rule changes expected; the rules test proves the access (owner yes; customer, another customer, guest and signed
  out no).

### Tests
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `today.test.tsx` | `AC-1: pending requests at the top with Confirm and Decline, then today's confirmed appointments in time order` | order of sections; buttons per request; rows sorted 11:00 → 15:00 → 17:00 although given out of order; stats | unit |
| AC-1 | `today.test.tsx` | `AC-1: confirming a request from Today …` | Confirm calls the store and the toast shows | unit |
| AC-1 | `tests/rules/today.test.ts` | `AC-1: the owner lists today's bookings …` | owner allowed; others refused | rules (emulator) |
| AC-1 | `e2e/owner-today.spec.ts` | `AC-1: …` | seeded request and confirmed bookings on `testDay()`; the screen shows them in order | e2e, both phones |

### States
- **Loading:** skeleton labelled "Loading today".
- **Empty:** "No bookings today – Enjoy a quiet day. New requests will appear here." (prototype copy).
- **Error:** "Couldn't load today. Check your connection." with Try again.
- **Success:** as above. The requests section has its own states (BKG-006).

### Risks
- **Timezone:** "today" must be the parlour date (`parlourDate`), not UTC. A test at 00:30 IST covers it.
- **Status filter:** a declined, cancelled or expired booking must not show. The test seeds each.
- **Query cost and indexes:** the list is one equality query (`date == today`), with statuses checked on the phone,
  so no composite index is needed.

### Out of scope
- Week calendar: ADM-002.
- Earnings, customers and reviews screens: their own stories.
- The same empty-cache offline problem as #134: a follow-up fix after the remaining stories (parent session's
  decision).

## Built (so far)

- `owner/today/todayStore.ts`, `firebaseTodayStore.ts` and `OwnerToday.tsx` as planned. `/owner` now shows it
  (`pages.tsx`).
- `OwnerRequests` has an `embedded` mode: an `h2` in a labelled section; only waiting requests; nothing when none
  wait. The Requests screen is unchanged; `requests.test.tsx` passes.
- `src/test/ownerToday.tsx` (`QuietOwnerToday`): an empty day and no requests, for the tests that only pass through
  `/owner`: `owner.test.tsx`, `signout.test.tsx` and `shell.test.tsx`. Their "Today" heading checks now match
  "Today · …".
- C-076 recorded in `knowledge/clarification-index.md`.
- Tests first:
  - `today.test.tsx` failed (module missing) before the code; its 8 tests pass now.
  - The whole web-ui unit suite passed 466/466 twice; lint and typecheck are clean.

## Where I stopped (2026-12-27, work window ended at 17:30)

Committed locally on `story/ADM-001-today-view` only. **Not pushed**: the full suite has not run yet.

Written but **not run yet** (they need the emulators; the lock was held by another session, with one more waiting,
so a run would not start before 17:30):
- `web-ui/tests/rules/today.test.ts`: AC-1. The owner may listen to `bookings where date == X`; customer, another
  customer, guest, another guest and signed out are refused. The owner gets exactly that day's bookings.
- `web-ui/e2e/owner-today.spec.ts`: AC-1 on both phones and at a tablet width (C-013), seeded over REST:
  - a waiting request (on `testDay()`) shows in "Waiting for your answer" with Confirm and Decline;
  - today's two confirmed bookings, seeded out of order, show in time order below it;
  - a declined one is absent;
  - screenshot `test-results/evidence/ADM-001-today-<phone>.png`.

Lint and typecheck pass for both files.

Still to do, in order:
1. Run both under the emulator queue. Each AC-1 test must be seen passing, and seen failing when the feature is
   mutated (e.g. drop the sort, or include declined).
2. Evidence screenshots (360 px, light and dark; loading, empty, error, success) via `e2e/evidence.spec.ts`.
3. `/verify-story`, the independent review subagent, `python tools/run.py generate`, the full suite under the
   emulator queue, push, PR into dev (`Closes #61`), then 5/5 green and CLEAN, and message the parent session.
