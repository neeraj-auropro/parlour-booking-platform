# Implementation review: ADM-005 Earnings summary
**Status**: Done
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

## Built

- `web-ui/src/owner/earnings/earnings.ts`: periods (today; Monday to today; the 1st to today) and the sums: only `done`
  adds money, no-shows are counted, top 5 services by amount with their share; broken numbers add nothing.
- `OwnerEarnings.tsx`: the screen (three period buttons with totals, the chosen period's total, visits and no-shows,
  top services with bars; loading, empty, error with Try again; "a record, not a payment system").
- `earningsStore.ts` / `firebaseEarningsStore.ts`: one owner-only `onSnapshot` on `bookings` where `date >=` the
  earlier of Monday and the 1st (single-field range, no composite index).
- `routes.tsx` (`/owner/earnings`), `pages.tsx` (export and a Settings row, C-077). No rule change was needed.

## Proved

| ID | Test | Level | Seen failing |
|---|---|---|---|
| AC-1 | `earnings.test.ts` "AC-1: today's, this week's (from Monday) and this month's totals…", "AC-1: top services by revenue…" | unit | 7/7 vs a stub |
| AC-1 | `earnings-screen.test.tsx` "AC-1: on opening she sees today's, this week's and this month's totals…" (+ axe), "AC-1: choosing a period…" | screen | 7/7 before the screen |
| AC-1 | `tests/rules/earnings-summary.test.ts` "AC-1: only the owner can read every booking…" | rules | mutation `allow list: if signedIn()` → fails |
| AC-1 | `e2e/earnings-summary.spec.ts` "AC-1: from Done bookings the owner sees…" (both phones, no console errors, screenshots) | e2e | 8/8 failed without the screen |
| V-1 | unit "V-1: only Done bookings count…", screen "V-1: cancelled and no-show bookings never add…", rules "V-1: only the owner closes a booking as Done…", e2e "V-1: cancelled, expired and no-show bookings never count…" | all | rules mutation `allow update: if signedIn()` → fails |
| V-2 | unit "V-2: totals use the price stored on each booking…", rules "V-2: the price stored on a booking cannot be changed…", e2e "V-2: totals use the price stored…" (menu now ₹1,000, booking ₹93,000 counts) | all | rules mutation `hasOnly([status, doneAt])` → `true` fails |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 | ✅ | tests above; e2e passes on Android and iPhone in the full suite on 728457d |
| V-1 | ✅ | tests above |
| V-2 | ✅ | tests above |
| Matches the prototype screen | ✅ | `#owner-earnings`: title, period pills, big total, top services with bars; Today added and copy per C-077; screenshots in `screenshots/` |
| Loading, empty, error, success | ✅ | screen tests "shows loading first…", "a load error offers Try again…", "a period with no completed visits says so…" |
| 360 px Android and iPhone | ✅ | e2e on both projects; 768 px and 1280 px: nothing scrolls sideways, every total shows |
| No console errors or warnings; no layout shift | ✅ | e2e AC-1 fails on any console error or warning (only Windows-WebKit's own transport retry message is not counted); skeleton holds the place while loading |
| Keyboard, accessible names, focus | ✅ | screen test "works by keyboard alone…"; buttons named "Today ₹900" etc.; axe with no violations; token focus ring |
| Reduced motion; contrast AA light and dark | ✅ | no animation on this screen; token colours only (FND-003 V-2); dark screenshot |
| Rules in the same PR | ✅ | no rule change needed; rules tests pin the existing owner-only list and Done rules |
| Rules tests for all roles | ✅ | `h.expect(..., ONLY_OWNER)` covers signed out, guest, customer, another customer and owner |
| Transactions | ✅ | read-only screen; no state change |
| Server timestamps | ✅ | nothing is written; "today" is parlour time from `parlourDate` |
| No personal data public | ✅ | only the owner can list bookings; the screen shows service names and amounts, no customer names |
| Process items | ✅ | READY at pick; branch from dev 8b758ca with dev merged since; plan approved under D-007; tests seen failing (table above); full suite in the PR; scope = 12 files, all in the plan; no `.only`, `eslint-disable`, `@ts-ignore` or `any` added; generate leaves no diff |

## Open after the independent review (28 Dec, 04:50)

The review found nothing that breaks AC-1, V-1 or V-2. To fix before merge:
1. **Must-fix:** no test exercises the India time zone on this screen (the plan's "at 23:30 IST" test was not
   written; the screen tests use a time that is the same day in UTC and IST). Add a screen test at
   2026-12-31T19:00Z (00:30 IST on 1 Jan): the query starts at Monday 28 Dec and the month reads January.
2. **Must-fix:** "today" is fixed when the screen opens. Left open past midnight (an installed app), Today and
   This month keep showing the old day. Recompute it when the app becomes visible again and once a minute.
3. Nit: the query has no upper bound and also streams future bookings; add `where('date', '<=', today)`, which
   matches the plan's "reads only this period".
4. Nit: amounts use `break-all` and can split mid-number at 360 px; use `break-words`.
5. Kept as is: a package and a service with the same name share one line (C-077 counts a package under its own
   name; the menu does not use the same name for both). The dummy phone number in the tests is the one dev's
   specs already use.

### Fixed (28 Dec, 04:55), tests first
- 1: screen test "counts days in India's time: at 00:30 on 1 January (IST) it is already January, in the week
  from Monday 28 Dec" (failed before the fix, as every screen test did once `watch` took the upper bound).
- 2: screen test "left open past midnight, Today moves on to the new day when the app is shown again"; the screen
  re-reads the parlour date on `visibilitychange` and once a minute, and the query follows it.
- 3: `watch(from, to, …)` with `where('date', '<=', to)`; the rules test's query has the same bound.
- 4: `break-words` on amounts.
Unit and screen tests 17/17; eslint, prettier and `tsc -b` clean.

## Full-run timeout in the loading test: cause and fix (28 Dec, 19:40)
On 28 Dec the screen test "shows loading first, and a load error offers Try again" timed out at 5 s twice in
the full unit run while e2e shared the machine; alone it takes 60 ms, and a full run on a quiet machine passed
606/606 (45 ms).
- Why 5 s: `src/test/setup.ts` sets Testing Library's `asyncUtilTimeout` to 5 s, the same as the test timeout,
  so a `findBy…` that never finds its element shows as a test timeout rather than "Unable to find".
- Cause (a test bug, not a slow screen): the test pushed data into the fake store as soon as the loading
  skeleton showed. While `findBy…` waits, Testing Library turns React's act environment off, so React renders
  the lazily loaded screen through its scheduler, which yields every few ms; under CPU load the skeleton is
  committed before the effect that calls `store.watch()` has run. `findBy` then returns after one
  `setTimeout(0)`, the push went to the store's silent no-op default and was lost, and the next
  `findBy('Today ₹900')` waited out the 5 s.
- Seen failing: a throw-away test that pushes before the screen subscribes reproduced the same
  `TestTimeoutError … 5000ms` (5066 ms) with the old no-op default; with the new guard it fails at once with
  "push() before the screen called watch()" (64 ms).
- Fix: the test waits until the screen has called `watch()` before pushing, and the fake store's `push` throws
  if called before that. The timeout was not raised. Unit and screen tests 17/17; prettier and eslint clean.
- Same cause, second place (CI run 52322608515 on af69876, 28 Dec 20:41): AC-1 checked `store.watch` right after
  `findByRole('heading')` and saw "Number of calls: 0", because the heading commits before the subscribing
  effect runs. The AC-1 check and the midnight test's last-call check now wait for the call (`waitFor`); the
  India-time check stays direct, since its region appears only after `watch` has delivered data.

## Final full suite (28 Dec, 21:03–21:49)
On bc299e7 (dev b8405da, ADM-003, merged), own ports, in a slot: check 614/614 (without .env, `--maxWorkers=2`),
build, test-tools, generate (no diff), lint-plan PASS; rules 147/147; e2e 205 passed, 5 failed, all iPhone and
none in this story: double-booking, google-sign-in (2 tests) and pending-requests passed alone on iPhone
(21:44–21:49); owner-sign-in is the known Windows-WebKit failure that passes in CI. Earnings passed on both
phones.
