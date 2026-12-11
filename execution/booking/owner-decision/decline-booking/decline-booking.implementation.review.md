# Implementation review: BKG-008 Decline a booking
**Status**: In progress
**Branch**: story/BKG-008-decline-booking  ·  **Issue**: #35  ·  **PR**: —

## Plan

### Approach
- **Decline with a reason (AC-1)**: each request card gets **Decline** next to Confirm. A dialog asks why, with
  quick choices (market practice: "That time is no longer free", "The parlour is closed then", "That service isn't
  available then") or her own words (up to 200 characters), then **Decline request** / **Keep it**.
- **Slot reopens**: one transaction re-reads the booking (still Requested, else "cancelled" / "already answered"),
  sets `status: 'declined', declinedAt: server time, declineReason`, and removes the booking's hold from
  `slots/{date}` (C-040), so the time shows free again at once.
- **Customer sees it**: her status page shows "Request declined", the reason, and **Book again** (to the menu).
- **Rules**: the owner may decline only a Requested booking, changing only `status`, `declinedAt` (server time)
  and `declineReason` (1–200 characters); on `slots` the owner may only remove holds (never add or change one).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button` | unit + rules + e2e |

### Out of scope
Suggesting another time (BKG-009), expiry (BKG-011), notifications (NTF).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction (decline reasons by
market practice: recorded as C-041). Plan written 2026-12-12.
