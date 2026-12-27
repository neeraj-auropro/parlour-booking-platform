# Implementation review: CX-007 Approve reviews
**Status**: Done
**Branch**: story/CX-007-approve-reviews  ·  **Issue**: #54  ·  **PR**: —

## Plan

### Approach
CX-012 saves each review as `reviews/{bookingId}` with `approved: false`. This story gives the owner a
**Reviews** screen (`/owner/reviews`, prototype `#owner-reviews`, opened from a new row on her Settings hub,
since Today is still a placeholder until ADM-001). It lists reviews in three groups: **Waiting** (never
decided), **On your page** (approved) and **Hidden** (decided, not shown). Each card shows the stars, the
comment, and "— {customer's name} · {date sent}". Waiting cards have **Show on site** and **Keep hidden**;
shown cards have **Hide**; hidden cards have **Show on site**. Approving sets `approved: true` and
`decidedAt` (server time); hiding sets `approved: false` and `decidedAt`. A hidden review is never deleted:
it stays in her records (AC-2).

"Visible to customers" (AC-1) means the rules let anyone, signed in or not, read approved reviews and
nothing else. Showing them on the customer pages is CX-008's carousel. Until then, the review's author sees
"Your review is on the parlour's page." on her review page (CX-012). Decided by market practice as C-070.

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/reviews/reviewAdminStore.ts` (new) | `OwnerReview {id, rating, comment, approved, decided, sentDate, customerName}`; `ReviewAdminStore { watch(cb, onError), setShown(id, shown) }`; context |
| `web-ui/src/owner/reviews/firebaseReviewAdminStore.ts` (new) | `onSnapshot` on `reviews` ordered by `createdAt` desc; customer names from `customers/{uid}` (owner-only, cached per uid); `updateDoc` `{approved, decidedAt: serverTimestamp()}` |
| `web-ui/src/owner/reviews/OwnerReviews.tsx` (new) | The screen: loading, empty, error (retry), the three groups, buttons (busy while saving), save failed |
| `web-ui/src/owner/pages.tsx` | export `OwnerReviews`; a **Reviews** row on the Settings hub |
| `web-ui/src/app/routes.tsx` | `/owner/reviews` → `OwnerReviews` (lazy, owner chunk) |
| `firestore.rules` | reviews: public `get`/`list` of approved ones; owner `list`; owner `update` of `approved` + `decidedAt` only |
| tests: `src/owner/reviews/reviews.test.tsx`, `tests/rules/approve-reviews.test.ts`, `e2e/approve-reviews.spec.ts` | AC-1, AC-2, V-1 |
| `web-ui/tests/rules/leave-review.test.ts` | comments only: the owner's approval and public read now exist (CX-012's assertions stay true) |
| `knowledge/clarification-index.md` | C-070 |

### Data & rules
`reviews/{bookingId}` gains one optional field, `decidedAt` (server time), set the first time the owner
decides. Waiting = no `decidedAt`; shown = `approved == true`; hidden = `decidedAt` set and `approved == false`.
No new names or phones: the owner's screen reads the name from `customers/{uid}`, which only she can read.

Rules (added to the CX-012 block):
- **get**: `resource.data.approved == true` (anyone) **or** as before (owner, the booking's customer).
- **list**: owner, or a query limited to `approved == true` (anyone). Waiting and hidden reviews are never
  listed for anyone else.
- **update**: owner only; the changed keys are only `approved` and `decidedAt`; `approved` is a bool;
  `decidedAt == request.time`. Rating, comment, customer and booking can't change, not even by the owner.
- delete: still refused for everyone (hidden reviews stay in her records).

Transactions: approving or hiding sets the same two fields whatever the current state, so a plain
`updateDoc` is enough (two taps give the same result); `updateDoc` fails if the review is gone.

### Tests
| ID | Test file | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/approve-reviews.test.ts` | `AC-1: the owner approves a review and anyone can then read it` | only the owner can approve; afterwards signed out / guest / customers can get it and list `approved == true`; before, they can't | rules |
| AC-1 | `src/owner/reviews/reviews.test.tsx` | `AC-1: a waiting review shows with its stars, comment and name; Show on site approves it` | card text; `setShown(id, true)`; it moves to On your page; axe | screen |
| AC-1 | `e2e/approve-reviews.spec.ts` | `AC-1: the owner shows a waiting review on the site and customers can read it` | seeded review, owner signs in, Settings → Reviews, Show on site; a signed-out REST query for approved reviews returns it; screenshots | e2e (both phones) |
| AC-2 | rules | `AC-2: the owner hides an approved review; customers can no longer read it, she still can` | hide allowed for owner; public get/list refused afterwards; owner get/list still works; delete refused | rules |
| AC-2 | screen | `AC-2: Hide moves a shown review to Hidden, where it stays and can be shown again` | `setShown(id, false)`; Hidden group keeps it; Keep hidden on a waiting one | screen |
| AC-2 | e2e | `AC-2: the owner hides a shown review; it leaves the public list but stays on her screen` | Hide; public query no longer has it; still listed under Hidden after reload | e2e |
| V-1 | rules | `V-1: only the owner can change a review's approval` | every identity: approve/hide refused except owner; the review's author can't approve her own; owner can't change rating/comment/customer, can't set a phone-clock `decidedAt`, can't delete | rules |
| V-1 | screen | `V-1: the screen is the owner's only; a failed save says so and changes nothing` | owner gate (non-owner sees no reviews); save failure alert, card stays put | screen |
| V-1 | e2e | `V-1: a customer cannot approve a review, even her own` | REST PATCH as the review's author and as another customer → 403; stored doc unchanged | e2e |

### States
Loading: skeleton "Loading reviews". Empty: "No reviews yet" ("Reviews customers send after a visit
appear here for you to approve."). Error: ErrorState "Couldn't load reviews." with Try again. List: the
groups with a count in each heading ("Waiting (2)"); a group with none is left out. Saving: that card's
buttons are disabled. Save failed: alert "Couldn't save. Check your connection and try again.", the card
stays where it was. Success: the card moves to its new group (the live listener confirms it) and a polite
status message, "Shown on your page." / "Hidden."

### Risks
- Someone other than the owner approves (or the author approves her own): rules tests for every identity (V-1).
- Waiting or hidden reviews leak to the public: rules tests that public get/list fail for them (AC-1, AC-2).
- The owner "edits" a customer's words: rules refuse any change other than `approved` and `decidedAt`.
- A missing customer name breaks the card: falls back to "Customer", as the booking page does.

### Out of scope
- Showing approved reviews on the customer pages, and which name they show: CX-008.
- A bell notice or count for a new waiting review: left as a follow-up. It needs the customer's review write to
  also write the owner's notice (CX-012 code and the notifications rules), outside this story's §4. Recorded in C-070.
- Replying to a review, deleting one: not asked for.

### Approval
Approved under standing approval D-007 (the person, 2026-12-04, recorded in memory). Plan written 2026-12-27.

## Built
- `OwnerReviews.tsx` (route `/owner/reviews`, owner chunk, behind OwnerGate), opened from a new **Reviews** row on
  the Settings hub (until ADM-001's Today links it). Groups **Waiting (n)**, **On your page (n)**, **Hidden (n)**,
  each a named region with a list of cards: stars (`role="img"`, "N out of 5 stars"), the comment (or "No comment,
  stars only."), "— {name} · {date sent}". Waiting: **Show on site** / **Keep hidden**; shown: **Hide**; hidden:
  **Show on site**. States: skeleton, "No reviews yet", ErrorState + Try again, buttons disabled while saving,
  save-failed alert (card stays), polite status "Shown on your page." / "Hidden.".
- `reviewAdminStore.ts` (interface, context) and `firebaseReviewAdminStore.ts` (live listener on all reviews,
  newest first; the name from the private `customers/{uid}` record, read once per customer, "Customer" if none;
  `setShown` writes `approved` and `decidedAt: serverTimestamp()` only).
- `firestore.rules` `match /reviews/{bookingId}`: get also when `approved == true` (anyone); list for
  `approved == true` queries or the owner; update by the owner only, changing only `approved` (bool) and
  `decidedAt` (`== request.time`); delete still refused.
- C-070 recorded (market practice).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | rules `approve-reviews.test.ts`: `AC-1: the owner approves a review and anyone can then read it` (waiting: only writer and owner read; approve: owner only; afterwards signed out / guest / other customer get and list `approved == true`; unfiltered or `approved == false` lists refused) | pass |
| AC-1 | screen `reviews.test.tsx`: `AC-1: a waiting review shows with its stars, comment and name; Show on site approves it` (card text, `setShown('w1', true)`, status, moves to On your page, axe clean); `AC-1: the Settings hub opens Reviews` | pass |
| AC-1 | e2e `approve-reviews.spec.ts`: `AC-1: the owner shows a waiting review on the site and customers can read it` (Settings → Reviews → Show on site; a signed-out REST query for approved reviews then returns it) | 2/2 (Android 360 px, iPhone) |
| AC-2 | rules: `AC-2: the owner hides an approved review; customers can no longer read it, she still can` (public get refused after hiding; owner get/list still work; delete refused; a hidden one can be shown again) | pass |
| AC-2 | screen: `AC-2: Hide moves a shown review to Hidden…`; `AC-2: Keep hidden decides a waiting review without showing it` | pass |
| AC-2 | e2e: `AC-2: the owner hides a shown review; it leaves the public list but stays on her screen` (gone from the public query; under Hidden after reload) | 2/2 |
| V-1 | rules: `V-1: only the owner can change a review's approval` (every identity for approve/hide/re-show; its own writer refused; owner cannot change rating, comment, customerId or add a field; phone-clock `decidedAt`, non-bool `approved`, missing `decidedAt` refused; delete refused for all) | pass |
| V-1 | screen: `V-1: the screen is for the owner only…` (non-owner redirected to `/`, `watch` never called); `V-1: a failed save says so and the review stays where it was` | pass |
| V-1 | e2e: `V-1: a customer cannot approve a review, even her own` (REST commit with server-time transform as the review's writer and signed out → 403, still unapproved; the owner's same write → 200 as a control) | 2/2 |

**Seen failing first** (2026-12-27, lock held, the old rules and route with the new tests):
- Screen: 8/8 failed on behaviour (no Reviews route or Settings row) once the store interface existed.
- Rules: 3/3 failed (`AC-1`, `AC-2`, `V-1`: the old rules had no public read and no owner update); leave-review 2/2 still passed.
- E2E: 6/6 failed (no Reviews screen). Then with the new code: rules 5/5, e2e 6/6.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | Tests above |
| AC-2 proved by a named test | ✅ | Tests above |
| V-1 only the owner changes approval | ✅ | Rules for every identity; e2e 403 for the writer and signed out |
| Matches the prototype screen | ✅ (note) | `#owner-reviews`: card with stars, quoted comment, "— name · when", Show on site (success) / Keep hidden (secondary) in two columns. Added: groups for decided reviews and Hide (AC-2). Title "Reviews" (see Deviations). `screenshots/CX-007-*.png` |
| Loading, empty, error, success | ✅ | Screen tests: skeleton, No reviews yet, ErrorState + Try again, status message and moved card |
| 360 px Android and iPhone | ✅ | e2e on both projects |
| No console errors; no layout shift | ✅ (note) | Android clean; iPhone only the known Windows-WebKit transport message (passes in CI) |
| Keyboard, names, focus | ✅ | Native buttons and links with names; regions named by their headings; axe clean |
| Reduced motion; AA contrast light and dark | ✅ | No motion added; tokens only; stars in `primary` as CX-012 (accent gold is below 3:1); dark screenshot |
| Rules in the same PR | ✅ | `match /reviews/{bookingId}` get/list/update |
| Rules tests for every identity | ✅ | signed out, guest, other guest, customer, other customer, owner |
| Transactions | ✅ (n/a) | The write sets the same two fields whatever the current state (idempotent), so no read-then-write |
| Server timestamps | ✅ | `decidedAt == request.time` enforced; phone clock refused (rules test) |
| No personal data in public documents | ✅ | Reviews hold no name or phone (CX-012 `hasOnly`); the owner's screen reads names from the private customer record; the owner cannot add a name (rules test) |
| READY when started | ✅ | `check-deps --story CX-007` READY (in the PR) |
| Branch, from latest dev | ✅ | `story/CX-007-approve-reviews` from origin/dev `39c2c3e`, dev merged before the push |
| Plan approved before coding | ✅ | D-007 |
| Every AC/V test failed first | ✅ | Above |
| check, build, rules pass | ✅ | Full suite in the PR |
| No scope beyond the story | ✅ | Screen, store, rules, route, Settings row, tests, C-070 |
| Review complete, Status Done | ✅ | This file |
| PR template, Closes, CI green | ⏳ | In the PR |
| `/review-pr` before merging | ✅ | Independent review below |

## Deviations
- C-070 (market practice): screen reached from Settings until ADM-001; groups for decided reviews; name from the
  private customer record.
- Heading "Reviews" instead of the prototype's "Approve reviews": the screen also hides and re-shows decided
  reviews, so the shorter title fits all of it; the Settings row and intro line say what it is for.
- "— name · date sent" instead of "2 days ago": an exact date reads the same whenever she opens it.

## Stubbed
None.

## Review fixes (independent review: nothing must-fix, 4 should-fix, 5 nits)
- **Should-fix: offline save blocked every other card.** Saves now run per review (a set of busy ids): one
  waiting for the network disables only its own card. Test: `while one save waits for the network, another
  review can still be decided` (failed first).
- **Should-fix: focus lost when the card moves group.** After a save, focus goes to the status message
  (`tabIndex={-1}`). Test: `after a decision, focus moves to the message so a screen reader hears it` (failed first).
- **Should-fix: the Firebase store had no unit test.** `firebaseReviewAdminStore.test.ts` (Firestore mocked): grouping
  and a pending `decidedAt` counted as decided, India date, rating clamp; an older slow snapshot never overwrites a
  newer one; name fallback; error path; `setShown` writes only the two fields.
- **Should-fix: a review that can't be read left the skeleton for ever.** The mapping's rejection now calls
  `onError` (error state with Try again). Test: `a review it cannot read reports an error…` (failed first).
- Nit fixed: a failed name read is no longer cached ("Customer" until the next snapshot asks again; failed first).
- Nit fixed: the failed-save test no longer carries the `V-1` prefix (V-1 is who may change approval).
- Nit noted for CX-008: approved reviews make `customerId` and `bookingId` readable; nothing public is keyed by uid,
  so keep it that way (no publicly readable data keyed by uid).
- Nits left: the comment is free text (her approval is the filter, as the story intends); a missing `createdAt`
  shows today (rules always set it).

## PR review fixes (independent review of PR #133: nothing must-fix, 4 should-fix, 5 nits)
- **Should-fix: focus was lost before the save was confirmed.** The cache moves the card at once, so focus now moves
  on the tap, before the server answers, with "Saving…" in the status line. Test: `the last one in a group: focus
  moves to the message at once, even before the save is confirmed` (failed first).
- **Should-fix: focus jumped to the top after every decision.** It now goes to the next review in the same group
  (the message only when the group is empty). Test: `after a decision, focus goes to the next review in the same
  group, not the top of the page` (failed first).
- **Should-fix: every card's buttons had the same names.** Each button is described (`aria-describedby`) by its
  review's words and name line. Test: `each button says which review it is for` (failed first).
- **Should-fix: the PR's review boxes were ticked on the pre-PR review.** Ticked again only now that this PR's
  review findings are resolved.
- Nits left: one malformed review shows the error state (the rules make it impossible); stars in `primary`
  (contrast, as CX-012); the last message stays until the next decision; a same-render double tap writes the same
  value twice (harmless); transaction n/a (idempotent write).
