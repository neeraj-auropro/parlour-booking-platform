# Implementation review: CX-012 Leave a review
**Status**: Done
**Branch**: story/CX-012-leave-review  ·  **Issue**: #59  ·  **PR**: #123

## Plan

### Approach
The status page of a booking marked Done already invites her with **Leave a review** to `/booking/:id/review`
(C-043, currently a placeholder). That route becomes the review form: her visit (date · time, services), a
1–5 star rating (required) and a comment (optional, up to 500 characters), and **Send review**. It writes
`reviews/{bookingId}` with `approved: false`: a review waiting for the owner, who approves it in CX-007.
After sending, and whenever she comes back, the page shows her review and "Waiting for the parlour to approve
it". The document id is the booking id, so there can only be one review per booking, and the rules allow
creating it (never updating it) only for the booking's own customer and only while the booking is Done (V-1).
Decided by market practice as C-065.

### Files
| File | Change |
|---|---|
| `web-ui/src/booking/reviewStore.ts` (new) | `ReviewStore` interface + context: `load(bookingId)` (her booking + her review, if any), `submit(bookingId, rating, comment)` |
| `web-ui/src/booking/firebaseReviewStore.ts` (new) | `getDoc` booking + review; `runTransaction`: re-read `reviews/{id}`, refuse if it exists (`AlreadyReviewed`), else `set` with `serverTimestamp()` |
| `web-ui/src/booking/LeaveReview.tsx` (new) | The screen: loading, not-yet-Done, error (retry), form (validation, sending, send failed), already sent |
| `web-ui/src/app/routes.tsx` | `booking/:id/review` → `LeaveReview` (lazy) instead of the placeholder |
| `firestore.rules` | `match /reviews/{bookingId}`: get for the booking's customer and the owner; create only as below; no update/delete (CX-007 adds the owner's approval) |
| tests: `review.test.tsx`, `tests/rules/leave-review.test.ts`, `e2e/leave-review.spec.ts` | AC-1, V-1 |
| `knowledge/clarification-index.md` | C-065 |

### Data & rules
`reviews/{bookingId}`: `{ bookingId, customerId, rating (int 1–5), comment (string ≤ 500), approved: false,
createdAt: server time }`. **No name or phone** — once approved it will be public (architecture: "approved:
everyone"), so the first name CX-008 shows is decided there (C-065).

Rules:
- **create** if signed in, the id is a booking whose `customerId` is her uid and whose `status == 'done'`,
  `customerId == uid`, `bookingId == id`, keys exactly those six, `rating` an int 1–5, `comment` a string ≤ 500,
  `approved == false`, `createdAt == request.time`. A second write to the same id is an update: refused.
- **get** if she owns the booking with that id (works before the review exists, so the page can tell) or owner.
- No list for customers, no update, no delete (CX-007 opens the owner's approval and the public read of
  approved reviews comes with CX-007/CX-008).

Transaction: the client re-reads the review in a transaction before creating it, so a double tap or a
second phone gets "You've already reviewed this visit" instead of an error; the rules enforce it anyway.

### Tests
| ID | Test file | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/leave-review.test.ts` | `AC-1: the customer of a Done booking can send a review, waiting for the owner's approval` | create allowed only for her; the owner can read it; shape checked (rating range, comment length, approved must be false, server time, no extra fields) | rules |
| AC-1 | `src/booking/review.test.tsx` | `AC-1: she rates a Done visit and sends it; it waits for the owner's approval` | stars + comment → `submit(id, 4, 'Lovely')`; success text; rating required; 500-char limit; not-Done state; loading, error + retry, send failed | screen |
| AC-1 | `e2e/leave-review.spec.ts` | `AC-1: after a Done visit she leaves a review and it waits for the owner's approval` | real guest session, seeded Done booking, Leave a review → form → sent; the stored document has `approved: false`; screenshots | e2e (both phones) |
| V-1 | `tests/rules/leave-review.test.ts` | `V-1: one review per booking, and only the booking's customer can write it` | every identity: only the customer creates; a second create/update refused; not for a booking not Done or not hers; id must match | rules |
| V-1 | `src/booking/review.test.tsx` | `V-1: a visit she has already reviewed shows her review, not a second form` | already-reviewed state; `AlreadyReviewed` on submit shows it too | screen |
| V-1 | `e2e/leave-review.spec.ts` | `V-1: coming back shows the review she sent, and another customer cannot review her visit` | reload shows her review, no form; a second write via REST as her refused | e2e |

### States
Loading: skeleton. Booking not found / not hers / not Done: "You can review this visit once it's done" with a
link back to the booking. Load error: ErrorState with retry. Form: stars (a labelled radio group, "1 star" …
"5 stars"), comment (optional, counter), **Send review**; "Choose a rating" if she sends without one; Sending…
(disabled); send failed: alert, form kept. Success / already sent: her stars and comment, "Thanks! Your review
shows on the parlour's page once she approves it." and a link back to the booking.

### Risks
- Someone reviews a visit that isn't hers or isn't done, or reviews twice: rules tests for every identity (V-1).
- She marks her own review approved: rules test (`approved` must be false).
- Public read leaking pending reviews: no list/get for anyone but her and the owner; tested.

### Out of scope
Approving and hiding (CX-007), showing approved reviews with first name (CX-008), owner bell notice of a new
review (CX-007's queue), editing or deleting a sent review (C-065), Book again (CX-011).

### Approval
Approved under standing approval D-007 (the person, 2026-12-04, recorded in memory). Plan written 2026-12-26.

## Built
- `LeaveReview.tsx` (route `/booking/:id/review`, its own lazy chunk) replaces the placeholder the status page's
  **Leave a review** already linked to (C-043). It shows the visit (date · time, services), five star radios in
  one named radiogroup ("1 star" … "5 stars"), an optional comment (counter, 500 max) and **Send review**.
  States: skeleton, "You can review this visit once it's done" (not Done, not hers, or missing), ErrorState with
  retry, "Choose a rating" (announced, linked to the stars), Sending… (disabled), send failed (alert, form kept),
  and **Thank you!** with her stars and comment, "waiting for approval" or "on the parlour's page".
- `reviewStore.ts` (interface, `AlreadyReviewed`, context) and `firebaseReviewStore.ts` (reads her booking and
  review from the server; creates `reviews/{bookingId}` in a transaction that refuses if one exists).
- `firestore.rules`: `match /reviews/{bookingId}` (get: the booking's customer or owner; create: own Done
  booking, exact fields, rating int 1–5, comment ≤ 500, `approved == false`, server time; no list, update or
  delete).
- C-065 recorded (market practice).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | rules `leave-review.test.ts`: `AC-1: the customer of a Done booking can send a review, waiting for the owner's approval` (every identity; guest too; owner and writer read it, nobody else; no list; shape: approved, rating range and whole stars, comment length, server time, no extra or missing field) | pass |
| AC-1 | screen `review.test.tsx`: `AC-1: she rates a Done visit and sends it…` (visit shown, rating required and announced, trimmed comment, `submit('b1','guest-1',4,…)`, thank-you state, axe clean on form and sent), not Done, not hers, loading → error → retry (axe clean), send failed keeps her input | pass |
| AC-1 | e2e `leave-review.spec.ts`: `AC-1: after a Done visit she leaves a review and it waits for the owner's approval` (real guest session; status page → form → sent; stored with `approved: false` and exactly the six fields; on Android by keyboard with a 3px focus ring) | 2/2 (Android 360 px, iPhone) |
| V-1 | rules: `V-1: one review per booking, and only the booking's customer can write it` (second write refused for everyone; no update/delete; not another's visit; not confirmed / no-show / missing; review id must be its booking; customerId must be hers) | pass |
| V-1 | screen: already reviewed shows her review, approved wording, reviewed meanwhile (`AlreadyReviewed`) shows that review, double tap sends once | pass |
| V-1 | e2e: `V-1: coming back shows the review she sent, and another customer cannot review her visit` (reload shows it; a second write as her → 403; someone else's visit shows nothing to send and a forged write → 403) | 2/2 |

**Seen failing first** (2026-12-26, lock held, the old rules and route with the new tests):
- Screen: 9/9 failed on the placeholder.
- Rules: AC-1 failed (`Rules do not match the expected access`). V-1 passed before the change: default deny
  already refuses every write it checks; it pins that the new create rule does not open them.
- E2E: 4/4 failed (no Leave a review form).

**Mutations** (each made a test fail, then restored): Done gate removed from the page (1 failed); the rules'
`bookingId == id` clause removed (V-1 failed, see PR). Removing the double-tap ref alone is not caught, because
the button is already disabled while sending; the test proves the behaviour (one send).

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | Tests above |
| V-1 one review per booking, only her | ✅ | Rules (every identity), screen, e2e (403s) |
| Matches the prototype screen | ✅ | The prototype has only the status page's "After your visit" card (C-047: Leave a review link, built by BKG-010). The form follows the app's card, field and button patterns; `screenshots/CX-012-*.png` |
| Loading, empty, error, success | ✅ | Screen tests: skeleton, not-Done, ErrorState + retry, form errors, thank-you |
| 360 px Android and iPhone | ✅ | e2e on both projects |
| No console errors; no layout shift | ✅ (note) | Android clean; iPhone only the known Windows-WebKit transport message (passes in CI) |
| Keyboard, names, focus | ✅ | Android e2e: Shift+Tab into the stars, ArrowLeft picks 4, `outline: solid 3px` on its label; every control named (axe) |
| Reduced motion; AA contrast light and dark | ✅ | No motion added; axe clean (jsdom); stars use `primary` (the prototype's `accent` gold is 2.9:1 on white, below 3:1 for graphics) |
| Rules in the same PR | ✅ | `match /reviews/{bookingId}` |
| Rules tests for every identity | ✅ | signed out, guest, other guest, customer, other customer, owner |
| Transactions | ✅ | The create re-reads in a transaction; the rules refuse a second write anyway |
| Server timestamps | ✅ | `createdAt == request.time` enforced |
| No personal data in public documents | ✅ | No name or phone in a review (rules `hasOnly`, e2e key set); reviews are not public yet |
| READY when started | ✅ | `check-deps --story CX-012` → `🟢 S4 READY CX-012 leave-review` |
| Branch, from latest dev | ✅ | `story/CX-012-leave-review` from origin/dev `1bb28e7` |
| Plan approved before coding | ✅ | D-007 |
| Every AC/V test failed first | ✅ | Above |
| check, build, rules pass | ✅ | Full suite in the PR |
| No scope beyond the story | ✅ | Page, store, rules, route, tests, C-065 |
| Review complete, Status Done | ✅ | This file |
| PR template, Closes, CI green | ⏳ | In the PR |
| `/review-pr` before merging | ✅ | Independent review below |

## Deviations
- C-065 (market practice). Stars in `primary` instead of the prototype's `accent` (contrast).

## Stubbed
None.

## Review fixes (independent review: nothing must-fix, 5 should-fix, 7 nits)
- **Should-fix: two rules clauses were never tested on their own** (`bookingId == id`, `customerId == uid`):
  the tests now use a second Done booking of hers and her own visit with someone else's uid.
- **Should-fix: "Choose a rating" was not announced** and the group was named twice (fieldset + radiogroup):
  now one radiogroup with `aria-invalid` and `aria-describedby`, and the message is `role="alert"`. The screen
  test asserts it (failed first: timed out).
- **Should-fix: star contrast** (`accent` 2.9:1 on white): stars use `primary`.
- **Should-fix: focus not evidenced**: the Android e2e now selects by keyboard and checks the 3px ring.
- **Nits taken:** axe on the sent and error states; a forged REST write on someone else's visit (403).
- **Kept:** the `!store` check (TypeScript narrowing); counter shows the untrimmed length (the sent text is trimmed);
  a signed-out visit shows "once it's done" (sign-in prompt can come later).

## Suite fix (after merging dev #121 NTF-003, #122 NTF-007)
- The full suite's iPhone run showed "Couldn't load your visit" in `V-1` once: the one-off server read
  (`getDocFromServer`) failed at a momentary connection drop (the Windows-WebKit transport error), as it would on
  a shaky phone network. The store now reads with a listener that waits for the server's answer and rides out a
  reconnect, giving up after 15 s (then the error state with Try again).
- Full suite after the fix and after merging dev #124 NTF-004 (`e0286c0`): check, build, tools, generate (no diff),
  plan lint pass; rules 126/126; e2e 157 passed, 3 failed, all on iPhone in other stories (hide-service,
  reschedule, owner-sign-in). Leave-review passed on both phones. Re-run alone: hide-service and reschedule pass
  (load flakes); owner-sign-in is the known Windows-WebKit transport error (passes in CI on Linux).
