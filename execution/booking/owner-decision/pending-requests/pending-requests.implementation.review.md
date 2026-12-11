# Implementation review: BKG-006 See pending requests
**Status**: In progress
**Branch**: story/BKG-006-pending-requests  ·  **Issue**: #33  ·  **PR**: —

## Plan

### Approach
- **Screen** `/owner/requests` (prototype `#owner-requests`): a live list of bookings with status `requested`,
  oldest first (`createdAt`). Each card: the customer's name (from `customers/{uid}`, C-017), the services, the
  day, time and length, the total, and "Auto-declines in 2 hr 15 min" (`createdAt + expiryHours`, C-031/C-037).
  Empty: "All caught up — No requests waiting." Loading skeleton; error with Try again.
- **Live (AC-2)**: one Firestore listener on `bookings where status == 'requested'` (sorted on the phone, so no
  composite index is needed) plus one listener per customer shown; a new request appears without a refresh.
- **Leaves within a minute (V-1)**: cancelled requests leave at once (their status changes, BKG-012); expired
  ones are hidden by the screen as soon as `createdAt + expiryHours` passes (re-checked every 30 seconds), even
  before the expiry job (BKG-011) marks them.
- **Length check (C-039)**: each request's length is compared with the current menu (packages recomputed from
  their services); a mismatch shows "Length differs from the menu (now 1 hr 15 min)" so she can check it.
- Confirm, decline and suggest buttons are BKG-007/008/009: not shown yet.

### Data & rules
Reads only: `bookings` (owner may list), `customers/{uid}` (owner may get), menu. No rules change; rules tests
confirm the owner's query works and customers' does not.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first` | unit + rules + e2e |
| AC-2 | `AC-2: a new request appears in the list without a refresh` | unit + e2e |
| V-1 | `V-1: requests that have expired or been cancelled leave the list within one minute` | unit + e2e |

### Out of scope
Answering requests (BKG-007/008/009), the expiry job (BKG-011), the Requests tab count badge (owner layout,
later), notifications (NTF).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.
