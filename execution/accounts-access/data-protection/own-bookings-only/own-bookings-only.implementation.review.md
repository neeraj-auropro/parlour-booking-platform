# Implementation review: ACC-007 Customers see only their own bookings
**Status**: Done
**Branch**: story/ACC-007-own-bookings-only  ·  **Issue**: #16  ·  **PR**: #86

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

## Built
- `firestore.rules`: bookings `list` only for a query asking for her own (`customerId == uid`) or the owner;
  `slots/{date}` read by everyone, written by no client.
- Sample availability `slots/2026-12-20` (`held` counts only) in `scripts/sample-data.mjs`, seeded by
  `npm run seed`; `default-deny` list no longer includes `slots`.

## Proved
| ID | Test (`web-ui/tests/rules/own-bookings.test.ts`) | Result |
|---|---|---|
| AC-1 | "AC-1: a customer reading bookings gets only her own (customer, guest; owner gets all)" | pass |
| AC-2 | "AC-2: anyone can read slot availability, which holds busy counts only" (all six identities) | pass |
| V-1 | "V-1: a bookings query without her customer filter is refused, not answered with an empty list" (no filter, by status, by phone, someone else's uid, signed out) | pass |
| V-2 | "V-2: availability holds no personal fields, and no client can write to it" (all identities; sample shape) | pass |

Before the rules change AC-1, AC-2 and V-2 failed. V-1 passed already (list was closed for everyone); it
guards the opening — mutation `allow list: if signedIn()` fails it.

**Mutations** (each failed a test, then reverted): list for any signed-in user; list without the owner;
slots writable by signed-in users; slots readable only when signed in; a sample slot with a name.

## Verified
| Item | Evidence |
|---|---|
| data: rules + tests for every identity | `npm run test:rules` 10 files / 37 tests |
| data: transactions, server time | no writes in this story (slots writes are BKG-003) |
| process: checks | `npm run check` 84 tests; build in CI |

## Deviations
- None in scope. Note for BKG-003: the slots transaction must keep `hasOnly(['held'])` with numeric counts.

## Review fixes (PR #86)
- Independent review: approve, no must-fix. Should-fix 1 (slots shape contract for BKG-003) recorded as
  **C-016** in the clarification index so BKG-003 sees it. Should-fix 2: the V-2 test proves "no client can
  write slots" while writes are closed; the real shape check moves to BKG-003 with C-016.
- **CI fix outside the story**: the fresh-clone CI job failed on ACC-002's unit test "AC-2: when another
  device signs out everywhere…" — it asserted the listener before the effect ran on a cold run. Now waits
  for it (`waitFor`); no product change.
