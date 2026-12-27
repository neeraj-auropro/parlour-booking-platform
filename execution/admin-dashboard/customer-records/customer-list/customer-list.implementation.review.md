# Implementation review: ADM-003 Customer list
**Status**: In progress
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
- **Data (C-074, Decided (market practice))**:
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
| `knowledge/clarification-index.md` | C-074 |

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
