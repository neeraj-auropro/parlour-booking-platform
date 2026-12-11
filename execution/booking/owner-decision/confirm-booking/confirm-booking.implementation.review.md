# Implementation review: BKG-007 Confirm a booking
**Status**: Done
**Branch**: story/BKG-007-confirm-booking  ·  **Issue**: #34  ·  **PR**: #105

## Plan

### Approach
- **Confirm (AC-1)**: each card on Requests gets **Confirm**. The store reads what the decision needs once (the
  booking, that day's other bookings, blocked dates, capacity), checks it with `confirmProblem`, then sets
  `status: 'confirmed', confirmedAt: server time` in a transaction that re-reads the booking. The card leaves the
  list and a toast says "Confirmed: Sneha, Wed 16 Dec · 4:00 PM". The customer's status page (BKG-003) watches
  her booking, so it switches to "You're booked!" immediately.
- **Refused with the reason (V-1)**: expired ("This request expired at 2:20 PM, so it can't be confirmed"),
  cancelled ("Sneha cancelled this request"), already answered; and, from earlier decisions, a time inside a
  day off (C-032: "… is inside a day off (Family function)") or one that would exceed capacity with confirmed
  bookings (C-040: "Overlaps Priya's confirmed booking at 4:00 PM").
- **Rules**: only the owner may confirm, only `requested` → `confirmed`, only `status` and `confirmedAt` change,
  `confirmedAt` is the server time, and the request must not have expired by the server's clock
  (`createdAt + expiryHours > request.time`). Blocks and capacity are screen checks (rules cannot query).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately` | unit + rules + e2e |
| V-1 | `V-1: an expired or cancelled request cannot be confirmed; the owner is told why` | unit + rules + e2e |

### Out of scope
Decline (BKG-008), suggest (BKG-009), notifications (NTF), releasing holds of expired requests (BKG-011).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- `src/owner/requests/confirm.ts`: `confirmProblem` (cancelled, already answered, expired, inside a day off,
  over capacity with confirmed bookings at any moment of the visit) and `problemText` (what the owner reads).
- `firebaseRequestStore.confirm`: reads settings (capacity), blocks and that day's bookings (with the names of
  confirmed ones) once, then a transaction re-reads the booking's status and either sets
  `status: 'confirmed', confirmedAt: server time` or returns the problem.
- Requests screen: **Confirm** on each card (named "Confirm Sneha, Wed 16 Dec 4:00 PM"), busy while sending,
  "Confirmed: …" status message; a refusal shows on the card as an alert. A card she has just tapped stays for a
  minute with its reason even if it has expired meanwhile (otherwise it would vanish without explanation).
- Customer status page: "You're booked!" and "See you on Wed 16 Dec at 4:00 PM. Pay at the parlour after your
  visit." as soon as the status changes.
- `firestore.rules` `confirming`: owner only; `requested` → `confirmed`; only `status` and `confirmedAt` change;
  `confirmedAt == request.time`; refused once `createdAt + expiryHours` has passed by the server's clock.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `confirm.test.ts`, screen `requests.test.tsx`, customer `src/booking/status.test.tsx`, rules `tests/rules/confirm-booking.test.ts` (owner only, for every identity; no other field, no phone time, no other status), e2e `e2e/confirm-booking.spec.ts` (customer requests and keeps her page open; owner confirms; her page shows "You're booked!" without a refresh) — "AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately" | pass |
| V-1 | unit (expired at 1:30 PM, cancelled, already answered), screen (cancelled reason on the card; expired just before the tap stays a minute with the reason), rules (expired, cancelled, declined refused), e2e (a request that expired seconds before the tap shows "This request expired at …, so it can't be confirmed.") | pass |

Tests failed before the implementation (module missing; no update rule). **Mutations** (each failed a test):
rules — any status, extra fields, phone time, no expiry check, any signed-in user; screen logic — expiry,
whole-day block, time block, capacity counted over the whole visit, requested bookings counted as confirmed.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-requests` / `#booking-status` | `screenshots/` owner after confirming; customer "You're booked!"; Android and iPhone |
| ui: states / a11y | confirm busy, confirmed message, refusal alert per card, connection failure with retry; buttons named per request |
| data | rules updated in this PR; rules tests for every identity; server time; transaction re-reads status |
| process: checks | `npm run check` 246 tests; build ok; `npm run test:rules` 83 tests; confirm, requests, request and blocks e2e 22/22 |

## Deviations
- Day-off and capacity checks are on the owner's screen (rules cannot query collections); C-032 and C-040
  obligations are met there. The prototype's Decline / Suggest buttons come with BKG-008/009.

## Review fixes (PR #105 review: nothing must-fix)
- Each card is busy on its own: confirming two requests quickly can no longer re-enable the second card's
  button early (test; a shared-busy mutation failed it).
- A confirm the rules refuse (expired by the server's clock in the last seconds, or her phone clock behind) is
  reported as expired, not as a connection problem (store test with Firestore mocked).
- C-040 notes that the day-off and capacity checks run just before the transaction (one owner: accepted).
