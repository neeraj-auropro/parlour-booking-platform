# Implementation review: ADM-003 Customer list
**Status**: Done
**Branch**: story/ADM-003-customer-list  ·  **Issue**: #63  ·  **PR**: —

## Plan

Approved under the standing approval D-007 (parent session, 2026-12-27).

### Approach
- **Screen `/owner/customers`** (prototype `#owner-customers`), reached from a "Customers" link on the owner's
  Today screen (as in the prototype; Today itself is still ADM-001's placeholder, so the link sits under it).
  - A "Search" field (placeholder "Name or phone"), then one row per customer: an initial avatar, her name and
    "7 visits · last 15 Nov" ("1 visit", "No visits yet" when none is Done yet).
  - States as in the prototype: loading skeleton, error "Couldn't load your customers. Try again in a moment."
    with Try again, empty "No customers yet — People appear here after their first booking.", and "No customer
    matches" when a search finds none.
  - Phone first, then tablet and laptop (C-013): the list stays one readable column inside the owner layout's
    content width.
- **Data (C-086, Decided (market practice))**:
  - Customers are the `customers/{uid}` documents (written with a customer's first booking request).
  - A **visit** is a booking the owner marked **Done** (BKG-010); the **last visit** is the latest Done booking's
    date. Requests, cancellations and no-shows are not visits.
  - Read once when the screen opens (owner lists `customers` and `bookings where status == 'done'`); counts are
    worked out on her phone. No new fields, so nothing that could drift out of step, and no rules change: both
    lists are already owner-only.
  - **Search** (on her phone, as she types): the name contains the words, ignoring case, or the phone number
    contains the digits typed (spaces, +91 and dashes ignored).
  - **Order**: most recent visit first; customers with no visit yet after them, by name.
- Tapping a customer (her history) is ADM-004, out of scope: rows are not links yet.

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/customers/customers.ts` | `customerRows` (counts, last visit, order) and `matches` (search) |
| `web-ui/src/owner/customers/customerStore.ts`, `firebaseCustomerStore.ts` | store interface and Firestore reads |
| `web-ui/src/owner/customers/OwnerCustomers.tsx` | the screen |
| `web-ui/src/owner/pages.tsx`, `web-ui/src/app/routes.tsx` | route and the Today link |
| `web-ui/src/owner/customers/customers.test.tsx` | unit and screen tests |
| `web-ui/tests/rules/customer-list.test.ts` | AC-1 rules test |
| `web-ui/e2e/customer-list.spec.ts` | AC-1 e2e on the emulators |
| `knowledge/clarification-index.md` | C-086 |

### Tests (written first, seen failing)
- AC-1 unit: counts and last visit from Done bookings only; search by name (any case) and by number (with +91 or
  spaces); order.
- AC-1 screen: loading, error + retry, empty, no match, and a search showing "N visits · last D MMM"; axe clean.
- AC-1 rules: the owner may list customers and Done bookings; signed out, guest, customer and another customer may
  not list customers, nor all Done bookings.
- AC-1 e2e (Android and iPhone, 360 px): seeded customers with Done, no-show and requested bookings; the owner
  searches by name and by number and sees the right visit count and last visit date.

### Risks
- Reads grow with the number of Done bookings. At a one-chair parlour that is a few thousand a year, well inside
  Spark's 50,000 reads a day for a screen opened a few times. If it ever grows, keep a per-customer count instead.

## Implementation log

### 2026-12-27 (work window ended 17:30, stopped here)
- Tests written first and seen failing: `src/owner/customers/customers.test.tsx` (6 tests) failed with the
  modules missing (16:45), then passed after the code: `npx vitest run src/owner` → 13 files, 137 tests passed.
- The AC-1 rules test (`tests/rules/customer-list.test.ts`) cannot fail before the change: both lists were already
  owner-only, and this story changes no rules. It pins that guarantee for the list screen.
- Lint (eslint, prettier) and typecheck pass on the changed files.
- **Not yet run:** the full local suite under the emulator lock (whole `npm run check`, build, scaffold, generate,
  lint-plan, test-tools, rules, e2e incl. `e2e/customer-list.spec.ts`), and the evidence screenshots
  (`$env:EVIDENCE_STORY='ADM-003'`). The lock queue had three sessions ahead at 16:48. Nothing pushed.
- **Next:** queue the full suite; fix anything red; capture screenshots into `screenshots/`; tick §9 with evidence;
  push; `/raise-pr`; `/review-pr`.

### 2026-12-27 evening: independent review and fixes
An independent review subagent read the diff, the story, the prototype and the rules. Its findings and what was done:

| # | Finding | Done |
|---|---|---|
| 1 must | The e2e seeded a `requested` booking with no `createdAt`: it would never expire and would show on the owner's Requests screen, breaking `pending-requests.spec.ts` counts when it runs concurrently | Now `cancelled`: no owner queue lists it, and it still proves "not a visit" |
| 2 should | The evidence block didn't check its writes or clean up | `expect(res.ok)` on each write; everything it seeded is deleted in `finally` |
| 3 should | No way back to Today (the prototype's top bar has one; an installed app has no browser back) | "‹" link "Back to Today", as on other owner sub-screens; test added |
| 4 should | A last visit in another year read like this year; the prototype says "today" | "last today", and the year when it isn't this year ("last 2 Dec 2025"), by the parlour's date; tests added |
| 5 should | Search results weren't announced to screen readers | A polite status: "3 customers" / "1 customer" / "No customer matches “zz”."; tested |
| 6 nit | "91 98765 43210" and "098765 43210" didn't match | Over 10 digits keeps the last 10 (stored numbers are 10 digits); tested |
| 7 nit | Reads grow with history | Known limit, already in Risks above (accepted by C-086) |
| 8 nit | Odd string split in a test | Fixed |
| 9 nit | The Customers link sits in ADM-001's placeholder Today | ADM-001 must keep a Customers link on Today (prototype `#owner-today`) |

The 4 new or changed unit/screen tests were run against the previous code first and failed (4 failed, 4 passed), then
passed with the fixes (8/8).

Found on the first screenshots: the avatar was a squashed pill, because `size-10` is not a size in this theme (only
the token sizes exist). It now uses `size-tap` (48 px) and `rounded-round`. `e2e/customer-list.spec.ts` checks that the avatar
is square and wider than 40 px; the earlier screenshots show the failing shape.

### Full local suite (after merging origin/dev with #140; slot 1, PARLOUR_PORT_BASE=auto → 22200, 2026-12-27 20:13–21:04)
```
npm ci            exit 0
npm run check     56 files, 475 tests passed (lint, format, typecheck, unit)   exit 0
npm run build     exit 0
test:scaffold     9 passed                                                     exit 0
generate          no diff · lint-plan: 68 stories, no cycles · test-tools OK
test:rules        46 files, 134 tests passed                                    exit 0
test:e2e          172 passed, 4 failed (all iPhone, none touch this story):
  hide-service AC-1      re-run alone: 1 passed  → load flake
  packages AC-1, V-1     re-run alone: 2 passed  → load flake
  owner-sign-in AC-1     re-run alone: fails ("Send failed since rewinding of the data stream failed"):
                         known local Windows-WebKit issue, also on dev, green on CI
  customer-list AC-1 passed on Android and iPhone
evidence (EVIDENCE_STORY=ADM-003): 4 passed → screenshots/
```

### Full local suite again (after merging dev up to #144; slot 1, PARLOUR_PORT_BASE=auto → 22210, 2026-12-28 01:18–02:34)
The merges brought in #141, #143 and #144. My clarification C-074 clashed with CX-004's and is now **C-086**.
```
npm ci            exit 0
npm run check     under full load: 6 timeouts, then 1 (slots-page "after 10 s" test from #144);
                  slots-page alone 3/3 passed; check on the final head: 60 files, 549 tests passed  exit 0
npm run build     exit 0
test:scaffold     under load failed on the same check; on the final head 9 passed                 exit 0
generate          no diff on the final head · lint-plan: 68 stories, no cycles · test-tools OK
test:rules        47 files, 137 tests passed                                                     exit 0
test:e2e          184 passed, 6 failed (all iPhone, none touch this story); re-run alone:
  double-booking, google-sign-in, hours, pending-requests, reschedule  passed → load flakes
  owner-sign-in AC-1   fails again: known local Windows-WebKit issue, also on dev, green on CI
evidence (EVIDENCE_STORY=ADM-003): 4 passed → screenshots/
```
Then #145 (plan only: specs, mocks, catalogue, clarification index; no app code) was merged as well. The board was
taken from dev and rebuilt with `generate`. After that, generate had no diff, lint-plan passed, and check (549) and
scaffold (9) passed.

### CI fix: racy loading test (2026-12-28)
CI's unit step failed in "AC-1: loading, then an error with Try again, then the list": `Loading customers` was "not in
the document". The fake store rejected at once, so on a fast runner the error had already replaced the skeleton when
`toBeVisible()` ran (`findByRole` had found it a moment earlier). The test now holds the first load open on a promise
and rejects it only after the skeleton has been seen, so the order is fixed and nothing depends on timing. It still
proves loading, then the error with Try again, then the list after a second load. Customer tests passed 5/5 in a row; check
60 files / 549 tests, scaffold 9, generate no diff. Only this test file changed, so rules, e2e and evidence were not re-run. CI on `218edfc`: 5/5 green.

### Full local suite after merging #133 (CX-007; slot 2, PARLOUR_PORT_BASE=auto → 22200, 2026-12-28 03:35–04:37)
The merge conflicted in `routes.tsx` and `owner/pages.tsx`, where both sides added a line; I kept both
(`OwnerCustomers`, `OwnerReviews`). The board was taken from dev and rebuilt with `generate`.
```
npm run check     62 files, 566 tests passed                                                    exit 0
npm run build     exit 0
test:scaffold     8 passed, V-3 failed: the unit run it starts hit a 5 s timeout in slots-page "after 10 s
                  without one it says so" (#144, not this story) while two other suites ran; that file alone 3/3
generate          no diff · lint-plan: 68 stories, no cycles · test-tools OK
test:rules        48 files, 140 tests passed                                                    exit 0
test:e2e          191 passed, 5 failed (all iPhone, none touch this story); re-run alone:
  approve-reviews, hide-service, notification-bell, pending-requests  passed → load flakes
  owner-sign-in AC-1   fails again: known local Windows-WebKit issue, also on dev, green on CI
evidence (EVIDENCE_STORY=ADM-003): 4 passed → screenshots/
```
The approve-reviews spec rewrote CX-007's screenshots during e2e; they were restored, not committed.

## Verification
- AC-1: `customers.test.tsx` (unit + screen, 9 tests), `tests/rules/customer-list.test.ts`, `e2e/customer-list.spec.ts`.
- Screenshots in `screenshots/`: 360 px Android and iPhone, light and dark (list, search by name, search by number,
  no match), tablet and laptop (C-013). Loading, error and empty states: screen tests.
- Accessibility: axe clean in the screen test; the search field and list are named; the result count is announced;
  the back link is named; everything is a native link or input (keyboard), focus ring from the shared field style.
- Data: read-only screen, no rules change (both lists owner-only, proved for all six identities).

### Merges of #148 (ADM-001) and #150 (CX-008), and the full suite on `a6e99b1` (slot 1, PARLOUR_PORT_BASE=auto → 22210, 2026-12-28 19:36–20:26)
- #148 replaced the placeholder Today. The Customers link is now in Today's "More" row, before Reviews, in the
  prototype's order (`owner/today/OwnerToday.tsx`). The customer tests use the shared `QuietOwnerToday` helper.
- #150 also took C-085, so this story's clarification is now **C-086** (index row and this story's files only).
- A first run at 19:18 failed throughout because `npm ci` stopped partway (exit 127) and left `node_modules`
  incomplete. `npm ci` alone then passed, and the suite was run again:
```
npm ci            exit 0
npm run check     596 passed, 1 failed: slots-page "after 10 s without one it says so" (#144, not this story)
                  timed out at 5 s under load; that file alone passes (3/3 earlier). Owner files that timed out
                  in an earlier loaded run passed alone (5 files, 64/64).
npm run build     exit 0
test:scaffold     8 passed; fresh-clone failed on the same slots-page timeout inside its check run
generate          no diff · lint-plan: 68 stories, no cycles · test-tools OK
test:rules        50 files, 144 tests passed                                                    exit 0
test:e2e          196 passed, 6 failed (all iPhone, none touch this story); re-run alone:
  hide-service, pending-requests, request-booking   passed → load flakes
  owner-sign-in AC-1   fails again: known local Windows-WebKit issue, also on dev, green on CI
  double-booking AC-1  fails again. Cause: a race the spec itself describes. When one screen's live update removes
                       "Request booking" before its tap, that page shows neither "Waiting…" nor "was just taken",
                       so `toBeVisible` fails. It is a customer booking flow ADM-003 does not touch; earlier runs
                       passed it alone. It is reported to dev as a follow-up.
  customer-list AC-1 passed on Android and iPhone
evidence (EVIDENCE_STORY=ADM-003): 4 passed → screenshots/
```
