# Implementation review: BKG-010 Mark done or no-show
**Status**: In progress
**Branch**: story/BKG-010-mark-done-no-show  ·  **Issue**: #37  ·  **PR**: —

## Plan

### Approach
- **Screen** `/owner/booking/:id` (prototype `#owner-booking`): the customer's name and status, day · time ·
  length, services, total, a WhatsApp link to her number, and **Mark done** / **No-show** for a confirmed booking.
  Before its start time the buttons are replaced by "You can mark it from 4:00 PM" (V-1).
- **Done (AC-1)**: `status: 'done', doneAt: server time`. Done bookings are what earnings add up (ADM-005). Her
  booking page then shows "Thanks for visiting!" and **Leave a review** (`/booking/:id/review`, built by CX-012).
- **No-show (AC-2)**: `status: 'no-show', noShowAt: server time`, and `customers/{uid}.noShows` goes up by one in
  the same write, so it is recorded against her (ADM-003 shows it).
- **Rules**: owner only; only a Confirmed booking; only these fields; server time; and only once its start time
  has passed by the server's clock. On `customers` the owner may only add one to `noShows`.
- **C-043 (practical)**: the owner reaches this screen from Today (ADM-001, which this story unblocks); until then
  it opens by link. The review form itself is CX-012.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review` | unit + rules + e2e |
| AC-2 | `AC-2: marking a past confirmed booking No-show records it against the customer` | unit + rules + e2e |
| V-1 | `V-1: a booking cannot be marked Done before its start time` | unit + rules |

### Out of scope
Today list and calendar (ADM-001/002), earnings view (ADM-005), the review form (CX-012), customer records (ADM-003).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.
