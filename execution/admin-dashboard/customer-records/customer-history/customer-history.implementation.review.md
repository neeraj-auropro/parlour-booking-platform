# Implementation review: ADM-004 Customer visit history

**Status**: Done

Story: `specs/admin-dashboard/customer-records/customer-history/customer-history.story.md` · Issue #64 ·
Branch `story/ADM-004-customer-history`, cut from `dev` at `b8405da` (ADM-003 merged).

`check-deps` when work started:
```
🟢 S5 READY   ADM-004  customer-history
```

## Plan

**Approval:** approved 2026-12-28 under the standing approval D-007, relayed by the parent session
("Parlour booking platform setup") with the task. Open points are decided by common salon-app practice
(standing instruction of 2026-12-11) and recorded as C-090.

### Approach
The owner's customer record (prototype `#owner-customer`) is a new owner screen at `/owner/customers/:uid`.
It shows:
- **Header:** avatar initial, name, and her number (formatted `98765 43210`) with "7 visits · 1 no-show".
- **History:** every past visit and no-show, newest first, each as "15 Nov · Threading, Fruit facial · Done".
- **Private note:** a text area with a "Save note" button.

The screen reads once:
- `customers/{uid}`;
- `bookings where customerId == uid` (the owner may list any bookings; one equality filter, so no index, sorted on the
  phone as CX-010 does);
- `customerNotes/{uid}`.

Saving writes `customerNotes/{uid}` = `{ text, updatedAt: serverTimestamp() }`. `customerNotes` is a new collection that
only the owner may read or write, so the note can never reach a customer (V-1). It is kept out of `customers/{uid}`
because the customer can read her own record.

**Ways in, as in the prototype:** each row of the ADM-003 list becomes a link to the record, and the owner's booking
page gets a "Customer history" link.

**Decided (market practice), C-090:**
1. History lists **Done** and **No-show** bookings only. Requests, suggestions, declined, expired, cancelled and
   upcoming confirmed bookings are not visits (as C-086 counts visits).
2. Lines read "15 Nov · services · Done/No-show", with the year when it isn't this year (as C-086). Items are named as
   booked (the booking's own item names, C-083).
3. She sees the full number (she already sees it on the booking page). The prototype's masked `98xxxxxx12` is
   demo data only.
4. One note per customer, up to 1000 characters, saved by a button with a "Note saved" status. Empty text is
   allowed: it clears the note. It is stored with the server's time and never shown to the customer.
5. An unknown uid shows "Customer not found" with the back link.

### Files
| File | Change |
|---|---|
| `firestore.rules` | New `match /customerNotes/{uid}`: owner read; owner create/update with only `text` (string ≤ 1000) and `updatedAt == request.time`; no delete |
| `web-ui/src/owner/customers/history.ts` | Pure: `historyRows(bookings)` (Done/No-show, newest first), `historyLine(row, today)`, `historyCounts` |
| `web-ui/src/owner/customers/customerRecordStore.ts` | `CustomerRecordStore { now, load(uid), saveNote(uid, text) }` + context |
| `web-ui/src/owner/customers/firebaseCustomerRecordStore.ts` | The three reads, and the note write with `serverTimestamp()` |
| `web-ui/src/owner/customers/OwnerCustomer.tsx` | The screen: states, header, history, note |
| `web-ui/src/owner/customers/OwnerCustomers.tsx` | Rows become links to `/owner/customers/:uid` |
| `web-ui/src/owner/booking/OwnerBooking.tsx` | "Customer history" link (prototype `#owner-booking`) |
| `web-ui/src/owner/pages.tsx`, `web-ui/src/app/routes.tsx` | Export and route `customers/:uid` |
| `web-ui/src/owner/customers/history.test.tsx` | Unit and screen tests |
| `web-ui/tests/rules/customer-history.test.ts` | Rules tests, all six identities |
| `web-ui/tests/rules/default-deny.test.ts` | Remove `customerNotes/c1` from "not opened yet": ADM-004 opens it to the owner only and its own test proves the rest |
| `web-ui/e2e/customer-history.spec.ts` | E2E on both phones |
| `web-ui/e2e/evidence.spec.ts` | `EVIDENCE_STORY=ADM-004` screenshots |
| `knowledge/clarification-index.md` | C-090 |

### Data & rules
- **Reads:** `customers/{uid}` (owner may get: existing rule); `bookings` where `customerId == uid` (owner may list:
  existing rule); `customerNotes/{uid}` (new, owner only).
- **Writes:** `customerNotes/{uid}` `{text, updatedAt}`, owner only. It is a single document with no read-then-write,
  so no transaction is needed; the server timestamp is checked by the rules.

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `history.test.tsx` | `AC-1: every visit and no-show, newest first…` | Rows and lines from mixed statuses; other statuses left out; year rule | unit |
| AC-1 | `history.test.tsx` | `AC-1: the owner opens a customer's record…` | Header, number, counts, history lines, note shown; axe clean | screen |
| AC-1 | `history.test.tsx` | `AC-1: she saves a private note…` | `saveNote(uid, text)` called; "Note saved"; error path keeps the text | screen |
| AC-1 | `history.test.tsx` | loading, error with retry, not found, no visits yet | States | screen |
| AC-1 | `history.test.tsx` | list row and booking page link to the record | Ways in | screen |
| AC-1 | `customer-history.test.ts` | `AC-1: the owner reads a customer, her bookings and her note, and saves the note` | Owner allowed | rules |
| V-1 | `customer-history.test.ts` | `V-1: no customer, guest or visitor can read or write owner notes, not even her own` | All other identities denied (get, set) on their own uid's note and another's | rules |
| V-1 | `customer-history.test.ts` | `V-1: a note must be text up to 1000 characters with the server's time` | Extra keys, too long, client time: denied | rules |
| AC-1 | `customer-history.spec.ts` | `AC-1: the owner opens a customer from the list and sees every visit, no-show and her private note` | Seeded Done/No-show/cancelled; history lines; note saved survives reload | e2e |
| V-1 | `customer-history.spec.ts` | `V-1: the customer cannot read her owner note` | Her ID token: GET and write `customerNotes/{her uid}` → 403 | e2e |

### States
- **Loading:** skeleton, "Loading customer".
- **Error:** "Couldn't load this customer." with Try again.
- **Not found:** "Customer not found" with the back link.
- **No visits:** "No visits yet" in History.
- **Note:** save shows "Note saved" (polite status); a failed save shows an alert and keeps the text.

### Risks
- The note reaching a customer: own collection, owner-only rules, rules tests for all six identities, and an e2e test
  with a real customer token (V-1).
- Counting a cancelled or upcoming booking as a visit: a unit test with every status.
- Reads grow with one customer's history: small (one customer), no index needed.

### Out of scope
- Editing visits or bookings (BKG stories).
- Earnings (ADM-005).
- Translating the screen (LNG-003).

## Implementation log

### 2026-12-28 evening: tests first, then the build
- **Tests written first**:
  - `history.test.tsx`: 1 unit and 5 screen tests;
  - `booking.test.tsx`: the "Customer history" link;
  - `tests/rules/customer-history.test.ts`: 3 rules tests;
  - `e2e/customer-history.spec.ts`: AC-1 and V-1;
  - `default-deny.test.ts`: `customerNotes/c1` removed from "not opened yet".
- **Seen failing, against stubs and the old rules**:
```
vitest  history.test.tsx + booking.test.tsx: 7 failed | 13 passed   (every new test failed; the old ones passed)
rules   customer-history + default-deny (rules unchanged): 3 failed | 1 passed
        "owner: expected allowed, was denied" in each of the 3 new tests
```
- **Built**:
  - `history.ts`, `customerRecordStore.ts`, `firebaseCustomerRecordStore.ts` and `OwnerCustomer.tsx`;
  - the route `customers/:uid` and its `pages.tsx` export;
  - list rows are now links (with a "›");
  - "Customer history" on the booking page;
  - the `customerNotes` rule;
  - C-090;
  - ADM-003's day wording moved into a shared `dayLabel()`.
  - ADM-003's row expectations gained the "›" (an intended change: rows are links now).
- **After**: `history` + `customers` + `booking` tests 14 + 15 passed; rules (customer-history, default-deny,
  customers) 10 passed.
- **Mutation check** (break the code on purpose, then restore it):
```
rules  read: if signedIn()        → AC-1, V-1 fail ("guest/customer…: expected denied, was allowed")
rules  no 1000-character limit    → V-1 size test fails ("owner: expected denied, was allowed")
app    cancelled counted as visit → 2 history tests fail
restored: rules 10/10, history 6/6
```

### 2026-12-28 night: independent review and fixes
An independent review subagent read the story, the prototype, C-090, the plan and the diff. It found nothing that must be fixed.

| # | Finding | Done |
|---|---|---|
| 1 should | Back always went to the list, even when she came from a booking's "Customer history" | Back returns to that booking ("Back to booking") when she came from it; test added |
| 2 should | The 1000 limit was tested only with ASCII; she may write Telugu or Hindi (C-083) | Rules cases: 1000 Telugu characters allowed, 1001 refused |
| 3 should | "Note saved." appeared already filled, which some screen readers don't announce | The status is always in the page and only its text changes; the test asserts that |
| 4 should | Opening another customer kept the previous record and note until the new load finished | The screen is keyed on the customer; test: no note is shown or saved across customers |
| nit | Loading had no heading | "Customer" heading while loading |
| nit | A note of only spaces was saved as is | Saved trimmed: only spaces clears it (C-090) |
| nit | The evidence block didn't check the write | Re-reads the note and checks its text |
| nit | The validation test was titled V-1 | Retitled AC-1 (data validation); V-1 tests stay on who can read |
| nit | A note can be created for an unknown uid | Not changed: the owner saves only from an existing customer's screen, and checking would cost a read on every save |
| nit | Unsaved text is lost on Back; the V-1 Auth account stays in the emulator | Not changed: no other owner screen warns about unsaved text, and the other specs leave their emulator accounts too |

The 3 new or changed screen tests were run against the previous code and failed (3 failed, 5 passed), then passed
(customers + booking: 30/30).

### 2026-12-28 night: full suite
First full run on `a9562dc` (slot 2, `PARLOUR_PORT_BASE=auto`, 21:47–22:38):
```
CI exit=0 · check: 66 files, 606 tests passed · build exit=0 · scaffold 9 passed · generate: no diff
lint-plan passed (68 stories) · tools OK · rules: 51 files, 147 tests passed (the Telugu cases included)
e2e: 200 passed, 6 failed; re-run alone:
  customer-list (android, iphone)   failed again: real, see below
  double-booking AC-1 (iphone)      failed again: the known race named in that spec's own comment
  owner-sign-in (iphone)            failed again: the known WebKit-on-Windows "Send failed since rewinding…"
  hide-service, pending-requests V-1 (iphone): passed alone (load flakes)
evidence (ADM-004) exit=0
```
- **customer-list was broken by this story.** The ADM-003 spec found the avatar as the row's only `aria-hidden`
  element. The new "›" is a second one, so Playwright's strict mode refused the locator. The spec now takes the first
  (the avatar). No app change.
- **Seen in the screenshots:** on Android the header broke "1 no-show" at its hyphen. Each part of the line now
  stays whole (the text is unchanged), and the screen tests match the whole line.
- origin/dev moved (ADM-005, `d2fb1fd`). It merged cleanly, and `generate` gives no diff. The full suite is re-run on
  the merged branch below.

### 2026-12-29 night: checks on the merged branch (new test rule)
dev moved again (CX-002, `2385825`). It merged with one conflict in the clarification index: CX-002 had taken C-087.
ADM-004's decision is now **C-090** everywhere it is cited. One local full suite was spoiled by a failed `npm ci`
(exit 127, a broken `node_modules`). A lone `npm ci` fixed it.

From 00:10 on 29 Dec the full suite runs on GitHub CI (user's decision, relayed by the parent session). The local
checks before the push, on `fffa5bf`:
```
npm run check (maxWorkers=2)  lint, format, typecheck passed; tests 620–622 of 628 passed, with the CPU at 100%
                              (other sessions). The 11 files that failed across two runs (a different set each time,
                              all but one at the 5 s timeout) passed when re-run with one worker: 113/113
build exit=0 · generate: no diff · lint-plan passed (68 stories)
rules   customer-history + default-deny + customer-list: 5 passed            (slot 2, PARLOUR_PORT_BASE=auto)
e2e     customer-history + customer-list, android + iphone: 6 passed
```
The evidence run showed that "No visits yet" was now matched twice on the no-visits screen: the header's parts sit in
their own spans. The evidence spec now matches History's own line.
```
evidence (ADM-004)  4 passed: android and iphone, light and dark, plus tablet and laptop   (slot 1, 00:45–00:49)
```
The full suite runs on GitHub CI for this PR.

### 2026-12-29 evening: `/review-pr` on PR #155 and fixes
An independent review (subagent, `/review-pr` procedure) was posted on the PR. It found nothing blocking.

| # | Finding | Done |
|---|---|---|
| 1 should | The AC-1 e2e seeds 2026 dates and expects lines without a year, so it fails from 1 Jan 2027 | The spec fixes the phone's clock at 20 Dec 2026 (`page.clock.setFixedTime`, as `available-slots` and `open-now` do). A copy with the clock at 5 Jan 2027 failed ("15 Nov 2026 · …"); the fixed spec passes on both phones. ADM-003's `customer-list` spec, also named, passed with the 2027 clock: its `last 15 Nov` pattern has no end anchor, so it was left unchanged |
| 2 should | Text typed during a slow save was replaced by the saved text, and "Note saved." still showed | The note is read-only while saving. A new screen test types during a pending save; it failed first, then passed |
| 3 should | The `/review-pr` box was ticked before any review was on the PR | This review is that `/review-pr`; it is recorded here |
| notes | Back adds a history entry; an empty `customerId` links to the list; malformed bookings would show a broken line | Not changed: the other owner screens' Back links do the same, and the rules make the other two impossible |
| notes | Header row differs slightly from the prototype (one `h1`); the box and the rule both count characters; the contract is met | Agreed, nothing to change |

Checks before pushing these fixes: `npm run check` (maxWorkers=2) 629/629 passed · build exit 0 · generate: no diff ·
lint-plan passed · e2e customer-history + customer-list, android + iphone: 6 passed (slot 1).

### 2026-12-29 night: second `/review-pr` on PR #155 at `86c41eb` and fixes
A fresh independent review subagent read the story file, the demo page and the prototype first, then the diff, and the
`customerNotes` rules line by line for every identity. Its review is posted on the PR. It found nothing blocking, and
it checked the first review's fixes.

| # | Finding | Done |
|---|---|---|
| 1 should | Three §9 ticks had no ADM-004 evidence: console, keyboard/focus, reduced motion/contrast | **Console:** the AC-1 e2e now fails on any console error or warning from sign-in to reload. A copy that logs one planted error failed. Only on local Windows WebKit are its known transport retries ("Send failed since rewinding…" and Firestore's "transport errored") not counted; CI counts everything. **Keyboard and focus:** every control is a native button, link or textarea, found by role and name in the tests; the global `:focus-visible` outline is in `src/styles/index.css`. **Motion and contrast:** the motion token is 0 ms under reduced motion (`tokens.css`); the screen adds no animation; the evidence runs with `reducedMotion: 'reduce'`; it uses only tokens (FND-003 V-1), and token pairs meet AA in light and dark (FND-003 V-2, `tests/unit/tokens.test.ts`) |
| 2 should | The PR's evidence block was from an older commit; "all CI checks are green" can't be true while PR policy waits for the Reviewer boxes | The evidence block now cites the CI run on the head commit; the Reviewer section records this review |
| note 7 | V-1 didn't check the other guest's own note | Added: all four non-owner identities are refused their own note |
| notes | Two devices saving at once can overwrite each other's note; a customer with bookings but no record shows "Customer not found"; Back clears the list's search; the evidence spec doesn't fix the clock; the header can wrap after a "·"; an empty name; same-day order not tested | Not changed. One owner makes two devices saving at once unlikely. The app always creates the customer record before a booking (ACC-003). The evidence spec is for screenshots only and is not run by CI. The rest are cosmetic or out of reach through the app; recorded for later polish |

Checks before pushing these fixes: `npm run check` (maxWorkers=2) 629/629 · build exit 0 · generate: no diff · lint-plan passed
· rules customer-history 3/3 · e2e customer-history + customer-list, android + iphone: 6 passed · planted console
error: the AC-1 copy failed, as it should.

### 2026-12-29 night: dev `f8e2b5d` merged (#160, audit finding 4)
#160 made the owner screens read from the server, so offline an empty phone cache can't read as "nothing here".
ADM-004's record store had the same gap: offline it could show "Customer not found", "No visits yet" or an empty note.
It now reads all three from the server (`getDocFromServer`, `getDocsFromServer`), so offline it shows the error with
Try again. `firebaseCustomerRecordStore.test.ts`, written first, failed against the cache reads (2 failed, 1 passed)
and passes now. Merge conflicts were only additions on both sides (`booking.test.tsx`, clarification index C-090/C-089);
both sides were kept.

### 2026-12-30: dev `9f6296f` merged (#151 ADM-002)
ADM-002 had also taken C-088, so ADM-004's decision is renumbered again, to **C-090**, everywhere it is cited.
