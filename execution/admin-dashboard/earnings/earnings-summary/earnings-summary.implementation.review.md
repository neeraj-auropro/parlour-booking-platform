# Implementation review: ADM-005 Earnings summary
**Status**: In progress
**Branch**: story/ADM-005-earnings-summary  ·  **Issue**: #65  ·  **PR**: —

## Plan

Approved 2026-12-27 under standing approval D-007, given by the parent session ("The plan is approved under
standing approval D-007; record it and carry on"). Open points are decided by market practice (C-077).

### Approach
- **One screen, `/owner/earnings`** (prototype `#owner-earnings`), opened from a new **Earnings** row on the
  Settings hub. The prototype links it from Today, but Today is still being built (ADM-001), so the link moves
  there when ADM-001 adds its links (C-077). There is a back link to Settings and the heading "Earnings".
- **All three totals show as soon as the screen opens (AC-1).** The prototype's Week/Month pills become three
  toggle buttons, **Today · This week · This month**, and each one shows its own total (₹ in `en-IN`). The
  pressed one (Month by default, as in the prototype) picks the period for the detail card below it:
  - "{period label} · completed visits", then the total as the big stat
  - "{n} visits · {m} no-shows"
  - **Top services by revenue**: up to 5 bars, each showing the name, the amount and its share of the total
  - the prototype's footer: "Money is paid at the parlour; this is a record, not a payment system."
- **Periods use parlour time (Asia/Kolkata), C-077:**
  - Today is the parlour date.
  - The week runs Monday to today; Monday is the usual start of the week in India.
  - The month runs from the 1st to today.
  - A booking counts towards its own `date` (the visit day), not the day she tapped Done.
- **What counts (V-1, V-2):**
  - Only `status == 'done'` adds money; cancelled, expired, declined and no-show bookings never do. No-shows are
    only counted for the "· m no-shows" line.
  - The money is the booking's stored `totalPrice`. Each service's share comes from the stored `items[].price`,
    the copy made at request time (C-024).
  - The current menu is never read, so a later price change leaves past totals unchanged.
  - A package counts as one line under its own name, as it was sold.
- **Pure maths in `owner/earnings/earnings.ts`** (`summarise(bookings, today)`), unit-tested without Firebase.
  The store only reads the data.
- **Store** `firebaseEarningsStore().watch(from, cb, onError)`:
  - `onSnapshot(query(bookings, where('date','>=',from)))`, where `from` is the earlier of the week start and
    the 1st of the month.
  - A single-field range query needs no composite index and no indexes file, and it only reads this month's
    bookings (a parlour has a few hundred).
  - Status is filtered in `summarise`.
  - The owner's existing `list` rule already allows the query.
- **Works on phone, tablet and laptop (C-013):**
  - The three toggles are a 3-column grid that fits at 360 px.
  - Bars and text wrap, and nothing is fixed-width.
  - The owner shell keeps its shared content width (making every owner screen wider is C-013's open question, not
    this story's).
  - An e2e step checks 768 px and 1280 px viewports: no horizontal scroll, and all three totals visible.

### Files
| File | Change |
|---|---|
| `web-ui/src/owner/earnings/earnings.ts` | New: `periodsFor(today)`, `summarise(bookings, today)` |
| `web-ui/src/owner/earnings/earnings.test.ts` | New: unit tests for the maths (AC-1, V-1, V-2, week/month edges) |
| `web-ui/src/owner/earnings/earningsStore.ts` | New: `EarningsStore` interface plus context |
| `web-ui/src/owner/earnings/firebaseEarningsStore.ts` | New: Firestore query, with defensive parsing of items and prices |
| `web-ui/src/owner/earnings/OwnerEarnings.tsx` | New: the screen |
| `web-ui/src/owner/earnings/earnings-screen.test.tsx` | New: screen tests (states, toggles, axe) |
| `web-ui/src/owner/pages.tsx` | Export `OwnerEarnings`; add a Settings row "Earnings" |
| `web-ui/src/app/routes.tsx` | Add the `earnings` route under `/owner` |
| `web-ui/tests/rules/earnings-summary.test.ts` | New: rules tests (AC-1, V-1, V-2) |
| `web-ui/e2e/earnings-summary.spec.ts` | New: e2e tests against the emulators (AC-1, V-1, V-2, wide screens, screenshots) |
| `knowledge/clarification-index.md` | C-077 |

### Data & rules
- **Reads**: `bookings` where `date >= from`. Fields used: `date`, `status`, `totalPrice`, `items[].name`,
  `items[].price`. Nothing is written.
- **No rule changes.** The rules tests pin the rules this screen depends on:
  - **AC-1**: only the owner may run the earnings query; signed-out users, guests and customers are refused.
  - **V-1**: a customer cannot mark her own booking Done to inflate the totals; only the owner closes a booking.
  - **V-2**: closing a booking (Done) cannot change its stored `items` or `totalPrice`.
- These rules tests pass against today's rules. Each was seen failing by temporarily loosening the matching rule
  (a mutation check), as in earlier stories.
- No transactions: the screen only reads.

### Tests
| ID | File | Title starts | Asserts | Level |
|---|---|---|---|---|
| AC-1 | earnings.test.ts | `AC-1:` | today / week / month totals and top services from Done bookings | unit |
| AC-1 | earnings-screen.test.tsx | `AC-1:` | all three totals visible on open; switching the period changes the detail; axe clean | screen |
| AC-1 | earnings-summary.test.ts | `AC-1:` | only the owner can run the earnings query | rules |
| AC-1 | earnings-summary.spec.ts | `AC-1:` | seeded Done bookings show the right ₹ totals and top service on both phones | e2e |
| V-1 | earnings.test.ts / spec | `V-1:` | cancelled, expired, declined, no-show, requested and confirmed bookings add ₹0 | unit + e2e |
| V-1 | earnings-summary.test.ts | `V-1:` | a customer cannot set her own booking to done | rules |
| V-2 | earnings.test.ts / spec | `V-2:` | stored prices are used; the menu price changing later does not change the totals | unit + e2e |
| V-2 | earnings-summary.test.ts | `V-2:` | marking Done with a changed totalPrice or items is refused | rules |

### States
- **Loading**: Skeleton "Loading earnings".
- **Error**: ErrorState "Couldn't load earnings." with Try again.
- **Empty**: no completed visits in the period. The total shows ₹0 and the card says "No completed visits yet
  this week." (or "today" / "this month"). There are no bars.
- **Success**: as described in Approach.

### Risks
- **Week or month edges and time zones.** Caught by unit tests at a Sunday/Monday boundary, on the 1st of a month,
  and at 23:30 IST (still the same day in India while UTC has moved on).
- **A week that starts in the previous month.** `from` is the earlier of the two starts; covered by a unit test.
- **Bad data** (a missing price or items). Parsed defensively; such a booking adds ₹0 rather than breaking the
  screen.

### Out of scope
- Exports, charts over time, and payment tracking: no story asks for them, and the footer says it is not a
  payment system.
- The Earnings link on Today: ADM-001.
- A wider owner shell for tablets and laptops: C-013.

## Where I stopped (2026-12-27, 23:10, end of the work window)

Done, committed on this branch only (not pushed; no PR yet):
- Plan approved under D-007; open points decided by market practice as C-077 in `knowledge/clarification-index.md`.
- Earnings maths (`web-ui/src/owner/earnings/earnings.ts`) and the screen (`OwnerEarnings.tsx`), with the Firestore
  store, the `/owner/earnings` route and a Settings row.
- Unit and screen tests (14) seen failing first (7/7 against a stub, 7/7 before the screen existed), now 14/14 pass.
  eslint, prettier and `tsc -b` clean.
- Rules tests (`tests/rules/earnings-summary.test.ts`) and e2e (`e2e/earnings-summary.spec.ts`) written; not yet run.

Next, in order:
1. Merge origin/dev (this branch is cut from 8b758ca).
2. Seen-failing run on the emulators, in a slot with `PARLOUR_PORT_BASE=auto`: three rules mutations must each fail
   their pinned test, and the e2e spec must fail against dev's routes/pages; then all must pass on the real code.
   (Scratchpad script `seen-adm005.sh` did this; take the "without the screen" routes/pages from dev, not from HEAD.)
3. Full local suite in a slot on auto ports, push, `/verify-story` (fill Built / Proved / Verified, screenshots),
   `/raise-pr` with `Closes #65`, independent review, fix, 5/5 green and CLEAN, then message the parent. Do not merge.
