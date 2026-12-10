# Implementation review: SET-011 Set request rules
**Status**: Done
**Branch**: story/SET-011-set-request-rules  ·  **Issue**: #27  ·  **PR**: #96

## Plan

### Approach
- **Screen**: the Booking rules screen (prototype `#owner-rules`) gets two more cards, as in the prototype:
  "Answer requests within — 4 hours, then auto-decline" and "Customers can cancel until — 3 hours before"
  ("Any time before" at 0). Same Change / Save / Cancel editor, focus and offline-safe save as SET-010; the
  save writes all five rules together from what is on screen.
- **Following the rules (AC-1)**: requests and cancellations are BKG stories (not built yet). A shared pure
  module `src/booking/requestRules.ts` gives `requestExpiresAt(createdAt, rules)`, `canCancel(start, now,
  rules)` (cut-off inclusive: allowed until exactly N hours before) and `rulesForCustomers(rules)`, the lines
  customers see before booking. BKG-003 (request), BKG-008 (expiry, Worker cron) and CX cancellation must use
  them, with the server's time deciding (architecture principle 4) — C-031.
- **Data**: `settings/parlour.rules.requestExpiryHours` (1–72) and `cancelCutoffHours` (0–72); placeholders 4
  and 3 (C-008). Rules tighten SET-010's "whole number ≥ 0" to these ranges (only changed keys are checked).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking` | unit (module + screen) + rules + e2e |

### States
As SET-010 (shared screen): skeleton, load error + retry, field errors, status, refusal alert.

### Out of scope
Making requests, expiring them and cancelling (BKG/CX stories); capacity (SET-009).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Booking rules screen (`src/owner/rules/OwnerRules.tsx`): cards "Answer requests within — 4 hours, then
  auto-decline" (1–72 hours, "Hours to answer") and "Customers can cancel until — 3 hours before" ("Any time
  before" at 0; 0–72, "Hours before"); same editor, focus, status and refusal handling as SET-010. The save now
  writes all five rules (`mergeFields`).
- `rulesStore.ts`: `BookingRules` extends `RequestRules`; defaults 4 and 3 (placeholders). `firebaseRulesStore`
  reads them (broken → default) and writes them.
- `src/booking/requestRules.ts`: `requestExpiresAt`, `canCancel` (cut-off inclusive), `rulesForCustomers`.
- Rules: requestExpiryHours 1–72, cancelCutoffHours 0–72 (replacing SET-010's "whole number ≥ 0").

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/requestRules.test.ts` "AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking" (+ no cut-off, singular wording); unit `src/owner/rules/rules.test.tsx` (same title: both saved, all five rules written; ranges; "Any time before"); rules `tests/rules/request-rules.test.ts` (owner saves, signed-out reader gets it; signed out, guest, customer, other customer refused; ranges); e2e `e2e/request-rules.spec.ts` (set in the app; customer-readable data → expiry 3 hours later, cancel allowed until exactly 4 hours before, customer lines) | pass |

Tests failed before the implementation (module missing; screen cards missing; range rules test failed on the
old rules). **Mutations** (each failed a test): cut-off edge `<`; cut-off ignored; expiry fixed at 1 hour;
"any time" wording off; UI expiry minimum 0.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-rules` | `screenshots/` all five rules, edit with error; light/dark; Android/iPhone |
| ui: states / a11y | shared with SET-010 (skeleton, load error + retry, field errors, status, refusal); axe on the page |
| data | rules tests for every identity; no personal data; server time decides expiry and cut-off in the BKG stories (C-031) |
| process: checks | `npm run check` 168 tests, lint/format/typecheck clean; build ok; `npm run test:rules` 64 tests; request-rules + booking-rules e2e pass on android and iphone |

## Deviations
- **C-031**: "new requests and cancellations follow them, and customers see the rules before booking" is proved
  through `requestRules.ts`; BKG-003 must store `requestExpiresAt` with each request and show
  `rulesForCustomers` before booking; the expiry job (Worker) and the cancellation story must decide with the
  server's time.

## Review fixes
Independent review of PR #96 (no blockers): customer wording "before your appointment"; owner status "any time before their appointment"; leftover word in a rules comment; C-031 question reference; PR number.
