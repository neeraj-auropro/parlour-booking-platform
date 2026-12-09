# Implementation review: ACC-007 Customers see only their own bookings
**Status**: In progress
**Branch**: story/ACC-007-own-bookings-only  ·  **Issue**: #16  ·  **PR**: —

## Plan

### Approach
Rules only (kind: data); every item is a rules test in the Firestore emulator with the FND-007 harness
(signed out, guest, other guest, customer, other customer, owner).
- **Bookings list (AC-1, V-1)**: today `list` is `false` for everyone (ACC-003). Open it as
  `allow list: if signedIn() && (resource.data.customerId == request.auth.uid || isOwner())`. Firestore
  evaluates list rules against the query, so a query filtered `where('customerId', '==', myUid)` is
  allowed, and any query without that filter (or with someone else's uid, or by phone) is **refused** with
  permission-denied — never an empty list (V-1). `get` stays as it is.
- **Availability (AC-2, V-2)**: open `slots/{date}` for reading by everyone; writes stay refused for all
  clients (the booking transaction that writes it is BKG-003, which must keep the shape). The document holds
  only counts per start time (`{ held: { "10:00": 1 } }`, architecture "public data has no personal
  fields"). V-2 is proved two ways: the rules refuse any client write to `slots` (so nobody can put a name or
  number there), and a test checks the seeded/sample slots shape has only `held` counts.
- Guest (anonymous) sessions are customers for this purpose: a guest lists only her own bookings (D-008).

### Files
| File | Change |
|---|---|
| `firestore.rules` | bookings `list` with the customer filter; `slots/{date}` read true, write false |
| `web-ui/tests/rules/own-bookings.test.ts` | AC-1, AC-2, V-1, V-2 |
| `web-ui/tests/rules/default-deny.test.ts` | drop `slots/…` from the not-yet-opened list |
| `web-ui/scripts/sample-data.mjs` (+ `.d.mts`), `scripts/seed.mjs` | a sample `slots/<date>` doc with counts only, for the demo and V-2 |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a customer reading bookings gets only her own (customer, guest; owner gets all)` | rules |
| AC-2 | `AC-2: anyone can read slot availability, which holds busy counts only` | rules |
| V-1 | `V-1: a bookings query without her customer filter is refused, not answered with an empty list` (no filter, another uid, by phone) | rules |
| V-2 | `V-2: availability holds no personal fields, and no client can write to it` | rules + sample-data check |

### Risks
- Opening `list` too wide → V-1 tests for each identity and each bad query shape; mutation `allow list: if signedIn()`.
- A later story writing names into `slots` → client writes refused here; BKG-003 must add `hasOnly(['held'])`.

### Out of scope
Booking history screen (CX-010); writing slots in a transaction (BKG-003); bookings create/cancel (BKG).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).
