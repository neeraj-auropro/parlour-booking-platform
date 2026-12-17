# Implementation review: BKG-009 Suggest a different time
**Status**: Done
**Branch**: story/BKG-009-suggest-new-time  ·  **Issue**: #36  ·  **PR**: #111

## Plan

### Approach
- **Owner suggests (AC-1)**: each request card gets **Suggest another time**. A dialog shows the booking days
  and, for the chosen day, the free start times that fit the request's length (`daySlots`, her own hold not
  counted). One transaction re-reads the request (still Requested) and the day (time still free), sets
  `status: 'suggested', suggestedDate, suggestedStart, suggestedAt: server time`, moves the booking's hold to the
  new time (so 17:30 is held) and removes it from the original time (so it reopens).
- **Customer answers**: her page shows "The parlour suggests another time — Wed 16 Dec at 5:30 PM instead of
  4:00 PM", by when to answer, **Accept** (becomes Confirmed at the new day and time; the hold is already there)
  and **No, thanks** (cancels the request and frees the suggested time — BKG-012's cancel).
- **No answer (V-1)**: the expiry job (BKG-011) also expires suggestions not answered within the expiry setting,
  counted from `suggestedAt`, and frees the suggested time.
- **Rules**: owner suggests only a Requested booking (only those fields; server time); on `slots` the owner may
  set the hold of a booking being suggested in the same write, exactly at the suggested time; the customer may
  accept her own suggestion before it expires (date/start become the suggested ones; server time), or cancel it.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline` | unit + rules + worker + e2e |
| V-1 | `V-1: if the customer neither accepts nor declines before expiry, the suggested slot is released` | worker + emulator + rules |

### Decisions
C-045 (market practice): any free time in the booking window can be suggested; she has the same expiry time to
answer, counted from the suggestion; "No, thanks" cancels the request.

### Out of scope
Notifications (NTF), suggesting several times at once.

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- Requests screen: **Suggest another time** on each card → `SuggestDialog` (booking days; the free start times that
  fit the request on the chosen day, its own hold not counted; **Suggest 5:30 PM**); "Suggested to Sneha: …";
  a refusal ("That time was just taken. Pick another.", cancelled, answered) shows in the dialog.
- `firebaseRequestStore.suggestTimes` / `suggest` (one transaction: request still Requested, time still free;
  booking → Suggested with suggestedDate/Start and server time; hold moved — same day: replaced; other day:
  removed from the original day and set on the new one).
- Customer page: "The parlour suggests another time", "Thu 17 Dec at 5:30 PM instead of Wed 16 Dec at 4:00 PM.",
  "Please answer by …", **Accept 5:30 PM** (→ Confirmed at the new time) and **No, thanks** (the cancel dialog;
  frees the suggested time). `firebaseBookingStore.accept`; cancel frees the hold on the suggested day.
- Expiry job: also suggestions, counted from `suggestedAt`, freeing the suggested day's hold.
- `firestore.rules`: `suggesting` (owner; Requested → Suggested; only those fields; server time; valid date and
  time); `suggestedHold` (owner sets exactly the suggested hold of a booking suggested in the same write);
  `accepting` (her own; Suggested → Confirmed at the suggested day and time; server time; before it expires);
  `cancelling` covers suggestions (until the suggested start).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | screen `requests.test.tsx` (dialog days/times, suggest, refusal) and `status.test.tsx` (suggestion shown, Accept → booked at 5:30, No, thanks → cancelled), rules `tests/rules/suggest-time.test.ts` (same day and other day, owner only for every identity; wrong hold, confirmed booking, extra fields, phone time, bad time refused; accept: hers only, exact day and time, no other fields; decline frees the hold), e2e `e2e/suggest-time.spec.ts` (customer asks 4:00 PM, owner suggests 5:30 PM, her page shows it, a visitor sees 4:00 PM free and 5:30 PM full, she accepts → You're booked! at 5:30 PM) | pass |
| V-1 | worker `test/expire.test.ts` (suggestion expiry counted from suggestedAt; suggested day's hold freed), emulator `tests/rules/auto-expire.test.ts` (unanswered suggestion → Expired, hold freed), rules (accepting after expiry refused) | pass |

Tests failed before the implementation. **Mutations** (each failed a test): any status suggested, phone time,
invalid time, accept at another time, accept after expiry, hold anywhere, someone else accepting.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-requests` ("Suggest another time") / `#booking-status` | `screenshots/` suggest dialog; customer suggestion with Accept / No, thanks; Android and iPhone |
| ui: states / a11y | loading times, none that day, chosen, busy, refused, failure; Accept busy/failure; axe on the dialog |
| data | rules updated in this PR; rules tests for every identity; transactions; server time |
| process: checks | web-ui `npm run check` 278 tests, build ok, rules 98 tests; worker 23 tests; suggest, cancel, decline, confirm, expiry and requests e2e 20/20 |

## Deviations
- C-045 (market practice): any free time in the window; same time to answer, from the suggestion; No, thanks cancels.

## Review fixes (PR #111 review: nothing must-fix)
- She can't accept once the suggested time has started (rule + page); the expiry job ends a suggestion at her
  answer deadline or its start, whichever is first; an expired request can't be suggested (rule + "expired" in
  the store, also when the server refuses). Mutations removing either rule check failed the tests.
- The owner sees suggestions waiting for an answer in "Awaiting her answer" on Requests (suggested time, what was
  asked, and until when she has to answer).
- Rules tests for misuse: rewriting a hold whose booking isn't being suggested there, two holds at once, a hold on
  the wrong day, accepting after the start.
- A same-day suggestion writes the hold with merge (no failure if the day's document is missing); her page offers
  Book again instead of Accept once the time to answer is over.
- Owner-side checks of the suggested time (offered, in the window) are on her screen only — owner-only, accepted.

## CI
GitHub Actions did not start (account billing / spending limit — for the person). Local substitute run: web-ui
`npm run check` 280 tests, rules 98, scaffold 9, worker 24, full e2e 113 passed + 3 iPhone failures that pass when
rerun alone (two timeouts in the long local run; the known local-only owner-sign-in reload flake).
