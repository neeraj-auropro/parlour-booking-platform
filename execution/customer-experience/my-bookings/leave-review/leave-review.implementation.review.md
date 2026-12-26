# Implementation review: CX-012 Leave a review
**Status**: In progress
**Branch**: story/CX-012-leave-review  ·  **Issue**: #59  ·  **PR**: —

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
