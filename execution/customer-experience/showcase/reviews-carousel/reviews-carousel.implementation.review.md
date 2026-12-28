# Implementation review: CX-008 Reviews carousel
**Status**: Done
**Branch**: story/CX-008-reviews-carousel  ·  **Issue**: #55  ·  **PR**: —

## Plan

### Approach
The home page already reads its public data over Firestore REST in one `load()` (CX-001, CX-003, CX-004). It
gains one more query: `reviews` where `approved == true` (the only reviews the rules let anyone list, CX-007).
The answer becomes `reviews: HomeReview[] | null` on `ParlourHome`. Each review has a first name, rating and
comment, and they are sorted newest-approved first (`decidedAt`); at most 10 are shown. A failed read only hides the
reviews, as offers do. The home page shows them as **What customers say** with a **Gallery** link beside the
heading (prototype `#home`; C-056). The cards sit in a horizontal row the customer swipes, which snaps to each card.
It never moves by itself: market practice, and auto-advancing carousels fail WCAG 2.2.2. With no reviews, the heading
row is left out, and a "See our work in the Gallery" link keeps C-056.

**First name (C-085, decided by market practice, as C-065 foresaw).** Reviews hold no name (C-065). When the owner
taps **Show on site**, the app also writes `firstName`: the first word of the customer's name from her private
record. Booking apps (Google, Urban Company) show reviewers this way. The owner's card says what will show ("Shows
as Priya"), so publishing it is her decision. Only the owner can write it, at most 30 characters. A review approved
before this story has no `firstName` and shows "— A customer".

### Files
| File | Change |
|---|---|
| `web-ui/src/home/reviews.ts` (new) | `HomeReview`, `reviewsQuery()`, `readReview(doc)` (skips unapproved or broken docs: V-1), `newestReviews()`, `firstNameOf(name)` |
| `web-ui/src/home/homeStore.ts` | `ParlourHome.reviews: HomeReview[] \| null` |
| `web-ui/src/home/homeData.ts` | `load()` runs the reviews query with the others; failure → `null` |
| `web-ui/src/home/HomePage.tsx` | `CustomerReviews` section: heading, Gallery link, swipeable list of cards (stars, comment, — first name) |
| `web-ui/src/owner/reviews/reviewAdminStore.ts`, `firebaseReviewAdminStore.ts`, `OwnerReviews.tsx` | `setShown(id, shown, firstName)`; showing writes `firstName`; the card shows "Shows as …" |
| `firestore.rules` | the owner's review update may also set `firstName` (string, ≤ 30) |
| fixtures (`home.test.tsx`, `install.test.tsx`, `homeData.ts` fallback) | `reviews` field |
| tests: `src/home/reviews.test.tsx`, `tests/rules/reviews-carousel.test.ts`, `e2e/reviews-carousel.spec.ts` | AC-1, V-1 |
| `knowledge/clarification-index.md` | C-085; C-056 closed |

### Data & rules
Read: `reviews` where `approved == true` (REST `runQuery`, `limit 20`, a single-field filter, so no composite index).
Write: the owner's update adds `firstName`. Rule: `affectedKeys().hasOnly(['approved','decidedAt','firstName'])`
and `firstName`, when present, `is string && size() <= 30`. There is no transaction: it is a single owner write with
no dependent state.

### Tests
| ID | File | Title starts | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/home/reviews.test.tsx` | `AC-1:` | home shows approved reviews with first name, stars, comment; Gallery link; REST query shape; failed read hides only reviews | unit |
| AC-1 | `src/owner/reviews/reviews.test.tsx` | `AC-1 (CX-008):` | Show on site passes the first name; card says "Shows as …" | unit |
| AC-1 | `tests/rules/reviews-carousel.test.ts` | `AC-1:` | owner sets `firstName` with approval; anyone lists approved reviews with it; a too-long name is refused | rules |
| AC-1 | `e2e/reviews-carousel.spec.ts` | `AC-1:` | an approved review seeded on the emulator shows on home with first name, rating, comment | e2e |
| V-1 | `src/home/reviews.test.tsx` | `V-1:` | a doc with `approved` not `true` is never shown | unit |
| V-1 | `tests/rules/reviews-carousel.test.ts` | `V-1:` | listing without the approved filter is refused; a customer cannot write `firstName` | rules |
| V-1 | `e2e/reviews-carousel.spec.ts` | `V-1:` | a waiting review never appears on home | e2e |

### States
Loading: the page skeleton (reviews arrive with the rest). Empty: no review section, just the Gallery link. Error:
reviews hidden, rest of home shown. Success: the carousel.

### Risks
- An unapproved review leaking: rules (list needs the filter) plus the reader's own check, both tested (V-1).
- The row causing horizontal page scroll at 360 px: the e2e checks the page width.
- A name published without the owner knowing: the card says it before she taps.

### Out of scope
- Reviews on the Gallery page (C-055 mentions them; this story's AC names the home page): follow-up.
- Editing the shown name; a review count or average on home.

### Approval
Approved under standing approval D-007 (the person, 2026-12-04, recorded in memory); the parent session asked for
this story on 2026-12-28. Plan written 2026-12-28.

## Built
- `web-ui/src/home/reviews.ts`: `HomeReview`, `reviewsQuery()` (approved == true, limit 20), `readReview()` (skips
  anything not approved or with a rating outside 1–5; "A customer" when no first name), `newestReviews()` (newest
  `decidedAt` first, 10), `firstNameOf()`.
- `homeData.ts` / `homeStore.ts` / `index.html`: `reviews` is read with the rest of the home page, and also started
  early by index.html in production (one read, as for offers); a failed read leaves `reviews: null`.
- `HomePage.tsx`: `CustomerReviews`, a "What customers say" heading with a **Gallery** link and a sideways-scrolling,
  snapping list of cards (`role=list`, `aria-label="Reviews"`, `tabIndex=0`, so a keyboard can scroll it). With no
  reviews, a "See our work in the Gallery" link (C-056).
- Owner: `setShown(id, true, firstName)` writes `firstName` with the approval; hiding writes nothing new. Waiting
  and hidden cards say "Shows on your page as “Meena”." before she taps (C-085). The CX-007 screenshots were
  regenerated, since those cards now carry that line.
- `firestore.rules`: the owner's review update may also set `firstName` (string, ≤ 30).
- `e2e/home-speed.spec.ts`: the expected early reads now include the reviews query.

## Proved
| ID | Tests (each seen failing before the change) |
|---|---|
| AC-1 | unit `src/home/reviews.test.tsx` (6 `AC-1` tests); owner `reviews.test.tsx` "AC-1 (CX-008, C-085)"; `firebaseReviewAdminStore.test.ts` "AC-1 (CX-008)"; rules `tests/rules/reviews-carousel.test.ts` (2 `AC-1`); e2e `e2e/reviews-carousel.spec.ts` "AC-1" (android + iPhone) |
| V-1 | unit "V-1: a review that is not approved is never shown"; rules "V-1: unapproved reviews are never visible…"; e2e "V-1: a review waiting for approval is never shown" |

**Seen failing first.** Against a stub `reviews.ts`, 9 unit tests failed. The rules AC-1 tests failed (2) before the
rule change. The e2e failed on android and iPhone (4) before the home page change. The unit and rules V-1 tests
passed before the change: CX-007's rules and a stub that shows nothing already met them. The mutation check proves
they guard the new code.

**Mutation check.** All 12 were caught (11 unit, 1 rules):
- unit: approved check removed; rating range widened; limit of 10 removed; order reversed; "A customer" fallback
  removed; 30-character cut removed; early read ignored; section not rendered; `tabIndex` removed; hiding publishes
  the name; owner not passing the name;
- rules: limit raised to 300.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | Tests above (unit, rules, e2e on both phones) |
| V-1 unapproved never visible | ✅ | Rules (list needs the filter, get refused, for signed out, guest, other customer); reader skips non-approved docs; e2e waiting review absent |
| Matches the prototype screen | ✅ (note) | `#home` "What customers say" + Gallery link, card with stars, comment, "— first name". Cards sit in a sideways row instead of stacked (the story is a carousel). `screenshots/AC-1-home-reviews-*.png` |
| Loading, empty, error, success | ✅ | Loading: the home skeleton (reviews come with the rest). Empty and error: no section, "See our work in the Gallery". Success: the carousel (unit tests) |
| 360 px Android and iPhone | ✅ | e2e on both projects; page `scrollWidth` ≤ viewport |
| No console errors; no layout shift | ✅ (note) | The section renders only once the home data is in, below the fold; nothing above it moves |
| Keyboard, names, focus | ✅ | The row is a named list with `tabIndex=0` and a focus outline (arrow keys scroll it); the Gallery link is named; stars `role=img` with a label; axe clean |
| Reduced motion; AA contrast light and dark | ✅ | No motion: no autoplay, no smooth scroll. Tokens only; stars in `primary`, as in CX-007/CX-012 (checked there in both themes) |
| Rules in the same PR | ✅ | reviews update may set `firstName` (string ≤ 30) |
| Rules tests for every identity | ✅ | signed out, guest, other guest, customer, other customer, owner |
| Transactions | ✅ (n/a) | Single owner write of fixed fields, no read-then-write |
| Server timestamps | ✅ | `decidedAt == request.time` unchanged; ordering uses it |
| No personal data in public documents | ✅ (note, C-085) | Only the first name the owner publishes on approval, which the customer is told about when she writes the review; no phone, no full name, no account name copied |
| READY when started | ✅ | `check-deps --story CX-008`: 🟢 S4 READY |
| Branch, from latest dev | ✅ | `story/CX-008-reviews-carousel` from origin/dev `2ce893d` |
| Plan approved before coding | ✅ | D-007 |
| Every AC/V test failed first | ✅ (note) | Above. The unit and rules V-1 tests already held (CX-007), and the mutation check shows they guard the new code |
| check, build, rules pass | ✅ | Full suite in the PR |
| No scope beyond the story | ✅ (note) | Carousel, Gallery link (C-056), owner-side first name and the CX-012 copy line (C-085) |
| Review complete, Status Done | ✅ | This file |
| PR template, Closes, CI green | ⏳ | In the PR |
| `/review-pr` before merging | ✅ | Independent review above |

## Deviations
- The early read in `index.html` also fetches the reviews, so the 2-second home budget is unchanged (one parallel
  request). `home-speed.spec.ts` lists it.
- Reviews on the Gallery page (C-055) are not added: this story's AC names the home page. Follow-up.

## Review fixes (independent review: nothing must-fix, 5 should-fix, 4 nits)
Each fix got its test first, seen failing (4 failed), then passing.
1. **The 10 newest really are the newest.** The query is ordered by `decidedAt` descending (in `reviewsQuery` and
   in index.html), with a composite index (`firestore.indexes.json`, referenced from `firebase.json`). Before, the
   limit of 20 picked them by document id.
2. **Initials and titles skipped.** `firstNameOf("K. Lakshmi")` gives "Lakshmi", `"Dr Meena Rao"` gives "Meena"
   and `"Smt. K V Padma"` gives "Padma".
3. **No "Customer" published.** When her name can't be read, nothing is published and there is no "Shows as" line
   (`UNKNOWN_CUSTOMER`).
4. **She is told.** CX-012's review screen now says "…with your first name…" (unit and e2e copy updated).
5. **Long comments shown in full** (no clamp; the prototype has none).
- Nits: the rules comment was updated (fixed). The stars stay `text-primary`, like the owner screen (prototype
  `--accent`; kept the same across both screens). The index.html query copy is now covered by the speed e2e
  through the real emulator query, ordered too. Re-showing a hidden review rewrites its first name: intended.
