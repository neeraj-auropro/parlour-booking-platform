# Implementation review: BKG-008 Decline a booking
**Status**: Done
**Branch**: story/BKG-008-decline-booking  ·  **Issue**: #35  ·  **PR**: #106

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

## Built
- Requests screen: **Confirm** and **Decline** side by side on each card. Decline opens "Decline Sneha's request?"
  with three quick reasons or "Something else" (her words, required, up to 200 characters), **Decline request**
  and **Keep it**; afterwards "Declined: Sneha, Wed 16 Dec · 4:00 PM". A refusal shows on the card.
- `firebaseRequestStore.decline`: one transaction re-reads the booking (cancelled / already answered are
  refused), sets `status: 'declined', declinedAt: server time, declineReason`, and removes its hold.
- Customer status page: "Request declined", "Reason: …", **Book again** (to the menu).
- `firestore.rules`: `declining` (owner only; Requested → Declined; only status, declinedAt = server time and a
  1–200 character reason); `holdsRemovedOnly` lets the owner free time on `slots` but never add or change a hold.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `requests.test.tsx` (reason chosen, own words required, Keep it, refusal on the card), customer `status.test.tsx` (reason and Book again), rules `tests/rules/decline-booking.test.ts` (booking declined and hold freed in one write: owner only, every identity; reason required and short; no other field; server time; only a waiting request; owner can't add or change holds; customers can't free time), e2e `e2e/decline-booking.spec.ts` (customer requests 6:00 PM; owner declines with a reason; her page shows it with Book again; a new visitor sees 6:00 PM free) — "AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button" | pass |

Tests failed before the implementation (no decline in the store; no rules). **Mutations** (each failed a test):
any status declined, other fields, phone time, empty reason, long reason, owner adding holds, owner changing
other fields on a day, anyone freeing time. The BKG-002 rules test that said no client can free time now allows
the owner (by design).

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-requests` / `#booking-status` | `screenshots/` decline reason dialog; customer declined page; Android and iPhone |
| ui: states / a11y | dialog (focus kept inside, Escape closes), radio group with a legend, required own words, busy, refusal on the card, axe on the dialog |
| data | rules updated in this PR; rules tests for every identity; one transaction for the booking and its hold |
| process: checks | `npm run check` 252 tests; build ok; `npm run test:rules` 84 tests; decline, confirm, requests, slot and request e2e pass |

## Deviations
- C-041 (market practice): the three quick decline reasons.

## Review fixes (PR #106 review: nothing must-fix)
- A decline being sent can't be called off (Keep it disabled, Escape ignored), and when it finishes only that
  card's dialog closes (test).
- The no-reason fallback on her page is tested; a dead error branch in the dialog was removed.
- The owner may remove any hold without the rules checking its booking: recorded in C-040 as accepted (only her
  app does it, and only for the booking it declines).
