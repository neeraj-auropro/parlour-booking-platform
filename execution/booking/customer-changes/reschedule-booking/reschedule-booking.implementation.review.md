# Implementation review: BKG-013 Reschedule a booking
**Status**: Done
**Branch**: story/BKG-013-reschedule-booking  ·  **Issue**: #40  ·  **PR**: #112

## Plan

### Approach
- **Ask (AC-1)**: on her confirmed booking, outside the cut-off (SET-011), **Change time** opens a picker (booking
  days and the free start times that fit her services; her own time not counted). One transaction sets
  `reschedule: { date, start, requestedAt: server time }` on the booking and holds the new time under the key
  `<id>_new` on that day; the original hold stays, so her confirmed time is still hers while the owner decides.
- **Owner decides**: Requests shows "Reschedule requests" with **Approve** (the booking moves: date and start
  become the new ones, the original hold goes, the `_new` hold becomes the booking's hold) and **Decline** (the
  request and its `_new` hold are removed).
- **V-1**: declining leaves the confirmed booking exactly as it was (status, date, start, hold).
- **Rules**: she may add `reschedule` only to her own Confirmed booking outside the cut-off (server clock), with
  server time; and only the matching `_new` hold; the owner approves or declines (only those fields).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: picking a new free time sends a reschedule request and keeps the original slot held` | unit + rules + e2e |
| V-1 | `V-1: if the owner declines the reschedule, the original confirmed booking remains as it was` | unit + rules + e2e |

### Out of scope
Rescheduling requests not yet confirmed (she can cancel and book again), expiry of unanswered reschedules
(recorded as C-046 follow-up), notifications.

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-12.

## Built
- Her booking page: **Change time** next to Cancel on a confirmed booking outside the cut-off (and none pending);
  `RescheduleDialog` (days; free times that fit, her own time not counted; **Ask for 6:00 PM**; **Keep my time**);
  then "You asked to move it to … Waiting for the parlour." while her booking stays as it is.
- `firebaseBookingStore.rescheduleTimes` / `reschedule` (one transaction re-checks the time; writes
  `reschedule: {date, start, requestedAt}` and the hold `<id>_new`).
- Requests: "Reschedule requests" section — "Wed 16 Dec · 12:00 PM → Wed 16 Dec · 6:00 PM", **Approve** (the
  booking moves; its hold replaces `<id>_new`; the original freed) and **Keep old time** (request and `<id>_new`
  removed). `firebaseRequestStore` watches `reschedule.date` (single-field range; no index needed).
- `firestore.rules`: `askingReschedule` (hers, Confirmed, outside the cut-off by the server's clock, exact map,
  server time, never without its `<id>_new` hold), `reschedulingDecided` (owner: decline changes only the
  request; approve moves to exactly the asked time with server time), `rescheduleHold`, `rescheduleMoved`.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `status.test.tsx` (Change time → dialog → request; booking unchanged meanwhile; none inside the cut-off) and `requests.test.tsx` (section, Approve), rules `tests/rules/reschedule.test.ts` (hers only for every identity; not a request, not inside the cut-off, not twice, exact hold, server time, valid time, never without the hold; approve owner only), e2e `e2e/reschedule.spec.ts` (confirmed 12:00 → asks 18:00; a visitor sees both full; owner approves; her page shows 6:00 PM) | pass |
| V-1 | screen (Keep old time), rules (decline owner only; can't change anything else; approve only to the asked time), e2e (owner keeps the old time; her page says 12:00 PM; only her original hold remains) | pass |

Tests failed before the implementation. **Mutations** (each failed a test): any status, no cut-off, phone time,
hold anywhere, approve to another time. A booking-side "one at a time" check duplicated the hold rule's and was
removed.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#booking-status` | `screenshots/` after asking (Android, iPhone) |
| data | rules updated in this PR; rules tests for every identity; transactions; server time |
| process: checks | `npm run check` 278 tests; build ok; rules 97 tests; reschedule, cancel, requests, confirm, decline, hold and request e2e 30/30 |

## Deviations
- C-046 (market practice).
- Branched from `dev` while #111 (BKG-009) waits for CI; both touch the rules and the booking page — to be
  reconciled when #111 merges. GitHub Actions is blocked by billing (see #111).

## Review fixes (PR #112 review: 1 must-fix, fixed)
- **Must-fix**: cancelling while a move is pending now clears the request and frees the asked time too (rules:
  `cancelling` may clear `reschedule`; `releasingCancelled` frees `<id>` and/or `<id>_new`, never anyone else's;
  e2e: after cancelling, the day has no holds left).
- Done / No-show wait until a pending move is answered (rule + owner screen note); approving needs the original
  time not to have started and the new one not to have passed.
- The asked time must be one the parlour offers (hours, break, grid, notice, window — `requestTimeOk`); a pending
  request can't be replaced. Tests for each; mutations removing them failed the tests.
- The picker can retry after a failed load.
- Owner-side trust (approve/decline not forcing the hold move) recorded as accepted, like C-043.
