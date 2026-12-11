# Implementation review: BKG-012 Cancel a booking
**Status**: Done
**Branch**: story/BKG-012-cancel-booking  ·  **Issue**: #39  ·  **PR**: #108

## Plan

### Approach
- **Cancel (AC-1)**: her booking page (`/booking/:id`) shows **Cancel booking** while it may be cancelled; a
  dialog asks "Cancel your booking?" (**Yes, cancel** / **Keep booking**). One transaction sets
  `status: 'cancelled', cancelledAt: server time` and removes the booking's hold, so the time reopens; the page
  then shows "Booking cancelled" and **Book again**. The owner's Requests list drops a cancelled request at once.
- **Inside the cut-off (AC-2)**: a confirmed booking less than the cut-off away (SET-011, default 3 hours) shows
  "It's less than 3 hours before your appointment, so it can't be cancelled here. Please call the parlour:" with
  the number as a tap-to-call link (`settings/parlour.whatsapp`; placeholder until the person gives it, C-008).
- **C-042 (market practice)**: a request not yet answered can be withdrawn any time before it starts (nothing is
  committed yet; and with 2 hours' notice and a 3-hour cut-off a fresh request would otherwise be stuck); the
  cut-off applies to confirmed bookings.
- **Rules**: she may cancel only her own Requested or Confirmed booking, changing only `status` and
  `cancelledAt` (server time); a Confirmed one only until `start − cut-off` by the server's clock. On `slots` she
  may remove only the hold of the booking she is cancelling in the same write (named in `released`).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: cancelling a booking more than the cutoff away makes it Cancelled and reopens the slot` | unit + rules + e2e |
| AC-2 | `AC-2: inside the cutoff she is shown the parlour's phone number to call instead` | unit + rules + e2e |

### Out of scope
The owner cancelling (later), refunds (no payments), notifications (NTF).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- Her booking page (`BookingStatus.tsx`): **Cancel booking** for a request not yet answered (any time before it
  starts, C-042) or a confirmed booking until the cut-off; dialog "Cancel your booking?" with the day and time,
  **Yes, cancel** / **Keep booking** (can't be dismissed while sending); then "Booking cancelled", "The time is
  free again for others." and **Book again**. Inside the cut-off: "It's less than 3 hours before your
  appointment, so it can't be cancelled here. Please call the parlour:" and a tap-to-call link. A failed cancel
  says so.
- `firebaseBookingStore`: `watchParlour` (cut-off and the parlour's number from `settings/parlour`), `cancel`
  (one transaction: status Cancelled with server time, hold removed and named in `released`), `now`.
- `firestore.rules`: `cancelling` (her own Requested or Confirmed booking; only status and cancelledAt = server
  time; before it starts; a confirmed one only until start − cut-off by the server's clock);
  `releasingCancelled` (exactly one hold removed, named in `released`, whose booking is Cancelled after this
  write); `newHoldOnly` tolerates `released` unchanged.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `src/booking/status.test.tsx` (dialog, cancel, Booking cancelled with Book again; Keep booking; failure), rules `tests/rules/cancel-booking.test.ts` (booking + hold for every identity: only her; no other field; server time; not a declined one; not someone else's hold; not a hold without cancelling; not two holds), e2e `e2e/cancel-booking.spec.ts` (she cancels; a new visitor sees 7:00 PM free) — "AC-1: cancelling a booking more than the cutoff away makes it Cancelled and reopens the slot" | pass |
| AC-2 | screen (inside the cut-off: the message and the tap-to-call link, no Cancel button; an unanswered request can still be withdrawn), rules (confirmed inside the cut-off refused; unanswered request inside it allowed; past start refused), e2e (her confirmed booking two hours away shows the number to call) — "AC-2: inside the cutoff she is shown the parlour's phone number to call instead" | pass |

Tests failed before the implementation. **Mutations** (each failed a test): any status, other fields, phone time,
no start check, no cut-off, cut-off for unanswered requests too, someone else's booking, any hold freed. Two
checks on freeing the hold were removed as redundant (only she can cancel her own booking; freeing a cancelled
booking's time is always right).

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#booking-status` ("Cancel booking") | `screenshots/` cancel dialog; call-instead view; Android and iPhone |
| ui: states / a11y | can cancel, dialog, sending, cancelled, failure, inside the cut-off, past start (nothing shown); axe on the dialog |
| data | rules updated in this PR; rules tests for every identity; one transaction; server time |
| process: checks | `npm run check` 262 tests; build ok; `npm run test:rules` 89 tests; cancel, request, hold, double-booking, decline, confirm, requests and slots e2e pass |

## Deviations
- C-042 (market practice): unanswered requests can be withdrawn any time before they start.
- The parlour's number is the placeholder `settings/parlour.whatsapp` until the person gives it (C-008).

## Review fixes (PR #108 review: nothing must-fix)
- The page re-checks every minute, so it moves into the cut-off on its own; a cancel the server refuses (too late
  by its clock) shows the number to call, not a connection message (test).
- With no number set, the sentence ends "Please call the parlour." (test).
- e2e: after she cancels, another customer requests the same time successfully (proves later requests on that
  day still pass the rules with `released` in the day's document).
