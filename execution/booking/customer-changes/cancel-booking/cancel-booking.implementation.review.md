# Implementation review: BKG-012 Cancel a booking
**Status**: In progress
**Branch**: story/BKG-012-cancel-booking  ·  **Issue**: #39  ·  **PR**: —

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
