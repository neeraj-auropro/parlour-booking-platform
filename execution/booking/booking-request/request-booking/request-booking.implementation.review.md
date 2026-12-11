# Implementation review: BKG-003 Request a booking
**Status**: In progress
**Branch**: story/BKG-003-request-booking  ·  **Issue**: #30  ·  **PR**: #101

## Plan

### Approach
- **Screen** `/book/confirm` (prototype `#book-confirm`), reached from Your details (ACC-003/004): a summary of
  the chosen services and packages with live prices (BKG-001 `selectionTotals`), the chosen day and time (BKG-002
  `readSlot`, re-checked with `daySlots`), her name and number, the note, the customer rules
  (`rulesForCustomers`, C-031), then **Request booking**. Missing pieces send her back to the right step (no
  services → menu; no or invalid time → pick a time; no details → your details).
- **Request (AC-1)**: one Firestore write creating `bookings/{id}` with status `requested`, then she goes to a
  status page `/booking/{id}` that reads "Waiting for the parlour to confirm" with the details and when it will
  be answered by (`createdAt + expiryHours`). The full status page with all states is CX/BKG later; this story shows the
  waiting state only.
- **Twice → once (V-1)**: the booking id is made once per attempt and kept in sessionStorage until it succeeds;
  the write is a *create* the rules allow only when the document does not exist, so a second tap (or a retry
  after a lost reply) cannot make a second booking. The button is busy while sending.
- **Snapshot (V-2, C-024)**: the booking stores `items: [{ kind, id, name, minutes, price }]`, `totalPrice`,
  and `minutes` (the total), chosen at request time; nothing later reads prices from `services` for this booking.
- **Shape (C-032, C-035)**: `{ customerId, date, start, minutes, items, totalPrice, status: 'requested',
  note, expiryHours, createdAt: serverTimestamp }`. The phone cannot know the server's time, so instead of
  `requestExpiresAt` the booking stores `expiryHours` (checked equal to the current rule) and expiry is
  `createdAt + expiryHours` (C-031 updated). Name and number stay in `customers/{uid}`
  (C-017) — never on the booking.

### Data & rules
- `bookings` create: signed in (guest or Google, D-008); `customerId == request.auth.uid`; exact keys; status
  `requested`; `createdAt == request.time`; `expiryHours` equal to `requestExpiryHours` read from
  `settings/parlour.rules` (C-031); date/start well-formed and the start inside the booking window and notice by
  `request.time` (C-030); 1–4 items (C-037: the rules' lookup limit), each checked with `get()` against the live service or package (exists,
  bookable — C-023 — same name, minutes and price) and totals equal to the sum; note ≤ 300 characters.
  Updates and deletes stay closed (owner decisions and cancelling are later stories).
- Slots and capacity are BKG-004 (hold) and BKG-005 (double booking): this story writes no `slots`.
- Rules tests for signed out, guest, customer, other customer and owner; e2e on both phone sizes.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: a request creates a booking with status Requested and shows that it is waiting for confirmation` | unit (screen) + rules + e2e |
| V-1 | `V-1: tapping the button twice creates one booking, not two` | unit + rules + e2e |
| V-2 | `V-2: the price and services are stored on the booking at request time` | unit + rules + e2e |

### States
Loading; missing-step redirects; sending (busy button); refused or offline ("Couldn't send your request…",
form kept); success → status page.

### Out of scope
Holding the slot (BKG-004), preventing double bookings (BKG-005), the owner's requests list (BKG-006),
notifications, cancelling.

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction to decide by market
practice. Plan written 2026-12-11; implementation starts next session.

## Progress (2026-12-11)
- Done: booking-create rules (`firestore.rules` `validRequest`) with `tests/rules/request-booking.test.ts`
  (AC-1, V-1, V-2), seen failing first; all 74 rules tests pass. Mutations killed: phone timestamp accepted,
  total not checked, price not checked, hidden service allowed, notice ignored, update allowed.
- Done (afternoon): `ConfirmPage` (`/book/confirm`), `BookingStatus` (`/booking/:id`, waiting state only),
  `bookingStore` (attempt id kept in sessionStorage as `parlour.request` until success) and
  `firebaseBookingStore`; the menu refuses a fifth item with "You can book up to 4 items at a time…" (C-037).
  Unit tests `src/booking/confirm.test.tsx` (AC-1, V-1 ×2, V-2, taken time, missing step) and the C-037 menu test
  were seen failing first; 216 unit tests pass; tsc, eslint, prettier clean. E2E `e2e/request-booking.spec.ts`
  (AC-1, V-1, V-2) passes on android and iphone; screenshots `test-results/evidence/BKG-003-{review,waiting}-*.png`.
- Mutations killed: no service cap, no package cap, new id per retry, full time accepted, attempt id not cleared,
  button not busy while sending (needed a slow-reply test). A ref-based double-tap lock survived and was removed
  as redundant (the busy button and the create-only rule already cover V-1).
- Related e2e (menu, time picker, details, Google sign-in, profile, request) 35/36 passed on the first run; the one
  failure was `menu.spec.ts` AC-1 on iphone seeing the seeded ₹60 threading price mid-test (a timing flake in the
  price-changing test, unrelated to this change); it passed on a rerun together with this story's e2e (10/10) and all
  74 rules tests. Worth watching in CI.
- Next: verification section (§9 evidence per item), `python tools/run.py generate`, PR, independent review,
  merge.

## Built
- `src/booking/ConfirmPage.tsx` (route `/book/confirm`, lazy): When / Services (each item, "Total (pay at the
  parlour)") / Your details (name, number, note, Change details) cards, "This is a request" banner, the customer
  rules (C-031), **Request booking** (busy while sending; "Couldn't send your request…" keeps the screen). The
  chosen time is re-checked live against holds, hours, blocks, rules and duration; a taken time shows "… is no
  longer available" with Pick another time. Missing services, time or details explain themselves and link back.
- `src/booking/BookingStatus.tsx` (route `/booking/:id`, lazy): "Waiting for the parlour to confirm", when the
  parlour will answer by (`createdAt + expiryHours`, India time, `answerBy.ts`), the stored items and total.
- `bookingStore.ts` (`attemptId`/`clearAttempt`: one id per attempt in sessionStorage `parlour.request`) and
  `firebaseBookingStore.ts` (create with `serverTimestamp`; live read of her own booking). `ItemList.tsx` shared.
- Menu: a fifth item (service or package) is refused with "You can book up to 4 items at a time…" (C-037).
- Rules: `bookings` create validated by `validRequest` (see Plan); updates and deletes closed.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `src/booking/confirm.test.tsx`, rules `tests/rules/request-booking.test.ts`, e2e `e2e/request-booking.spec.ts` — "AC-1: a request creates a booking with status Requested and shows that it is waiting for confirmation" (exact booking written; waiting page; signed-out, other customer, decided status, extra fields, phone timestamps, wrong expiry, outside the window all refused) | pass |
| V-1 | screen "V-1: tapping the button twice creates one booking, not two" (slow reply, double tap → one send) and "V-1: a retry after a failed send reuses the same booking id"; rules (second create and update refused); e2e (double click → exactly one booking in Firestore) | pass |
| V-2 | screen, rules (items must equal the live menu; totals must add up; 1–4 items), e2e "V-2: the price and services are stored on the booking at request time" (items and total read back from Firestore) | pass |

Tests failed before the implementation (modules missing; rules denied). **Mutations** (each failed a test): phone
timestamp accepted, total not checked, price not checked, hidden service allowed, notice ignored, update allowed
(rules); no service cap, no package cap, new id per retry, full time accepted, attempt id not cleared, button not
busy while sending (screen). A ref-based double-tap lock survived and was removed as redundant.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#book-confirm` | `screenshots/` nothing picked; review; waiting page; light/dark; Android/iPhone (C-038 for the differences) |
| ui: states / a11y | loading skeleton, error + retry, missing services/time/details, time taken, sending (busy), refused/offline (alert, screen kept), success; axe on the review and waiting pages |
| data | rules in this PR; rules tests for signed out, guest, customer, other customer; server timestamp only; no name or number on the booking (kept in `customers/{uid}`); a single create (no read-then-write, so no transaction needed — the rules check the live menu and settings) |
| process: checks | `npm run check` 218 tests; build ok (ConfirmPage 5.0 kB, BookingStatus 2.2 kB chunks); `npm run test:rules` 74 tests; request e2e 6/6 on android and iphone; neighbouring e2e (menu, slots, details, Google, profile) pass |

## Deviations
- **C-037**: at most 4 items per booking; `expiryHours` stored instead of an expiry time.
- **C-038 (market practice)**: button wording per the story; waiting page only (full status page is CX-009);
  selection cleared after a successful request; missing steps explained.

## Review fixes (PR #101 review: 2 must-fix, both fixed)
- **Opening hours enforced by the rules (C-026)**: a request must be on an open weekday, inside the hours, on the
  slot grid from opening time and clear of the break; tests for before opening, after closing, into and inside
  the break, off-grid, night and the weekly day off. To stay under the rules' 1,000-expression limit for the worst
  case (4 services from 4 categories, now tested), items are compared as whole maps, the start instant is worked
  out once, and saved settings are trusted as validated on save. Duplicate items are refused.
- **A retry after a lost reply** now looks for the booking: if it exists and is hers, she goes to its page and
  the attempt is cleared (test: the fake saves and then throws).
- **Refusals are explained**: "Something has changed (the time, a price or the parlour's rules)…" instead of a
  connection message; the time is checked again at the tap (and every minute); more than 4 items are stopped on
  this screen too; her details failing to load is an error with Try again, not "Add your details".
- **Not found**: a missing or someone else's booking (refused by the rules) shows "Booking not found" (e2e).
- **Tests**: V-2 changes a price while the page is open and checks the booking keeps the price at the tap; the
  e2e checks the exact stored item, minutes and price; notice tested by raising it to 72 hours; window boundary;
  owner held to the same checks.
- **Package minutes and blocked dates** are not checked by the rules (lookup and expression limits): recorded as
  C-039 with obligations for BKG-006/007.
- Mutations on the fixes (each failed a test): hours start, end, grid, break, duplicates, notice, window; lost
  reply not looked up; refusal shown as connection; no re-check at the tap; no item cap here; details failure
  hidden. A closed-day `h is map` check was removed (a closed day already fails to evaluate, which refuses).
