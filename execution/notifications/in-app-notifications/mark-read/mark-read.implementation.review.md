# Implementation review: NTF-002 Mark notifications read
**Status**: Done
**Branch**: story/NTF-002-mark-read  ·  **Issue**: #42  ·  **PR**: —

## Plan

### Approach
- **AC-1**: in the Notifications list (NTF-001), each item is already a link to its booking. Tapping an **unread** item
  now also marks it read — `notifications/{bell}/items/{id}.read = true` — and the booking opens at once (the write
  doesn't hold up the navigation; Firestore queues it offline). The bell's live unread count (NTF-001) drops by
  itself, and the item loses its "New" mark. Tapping an item already read just opens the booking (no write).
- Same component for the customer's bell and the owner's, so both work; the story's persona is the customer.
- **Rules**: the person whose bell it is (the customer on her uid; the owner on `owner`) may change **only** `read`,
  and only to `true`. Nobody else can; nothing else in the item changes (it stays tied to its booking change, NTF-001).
  A booking change of the same kind later (a repeated move ask/answer) still refreshes the item as unread (C-050).

### Files
| File | Change |
|---|---|
| `web-ui/src/notifications/bellStore.ts`, `firebaseBellStore.ts` | `markRead(bell, id)` — `updateDoc(read: true)` |
| `web-ui/src/notifications/NotificationsList.tsx` | tapping an unread item marks it read, then opens the booking |
| `firestore.rules` | the bell's person may set `read` to true, nothing else |
| tests below | |

### Data & rules
- Write: `notifications/{bell}/items/{id}` — `read: true` only (`diff().affectedKeys().hasOnly(['read'])`,
  `read == true`), by `isOwner()` for `owner`, `isSelf(bell)` otherwise. One field set to a constant: it doesn't
  depend on current data, so no transaction is needed; no timestamp is written.

### Tests (written first, seen failing)
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/mark-read.test.ts` | `AC-1: …` | each identity: only the bell's person can mark its item read; only `read`, only to true | rules |
| AC-1 | `src/notifications/mark-read.test.tsx` | `AC-1: …` | tapping an unread item marks it read and opens the booking; a read item opens without a write; a failed write still opens it | unit |
| AC-1 | `e2e/mark-read.spec.ts` | `AC-1: …` | customer with an unread item: bell shows 1; tap it in the list → her booking page opens, the bell shows no count, the item is stored read | e2e |

### States
Unchanged from NTF-001 (loading, empty, error, list); an item turns from "New" to read when tapped.

### Risks
Rules letting someone else (or the writer) flip `read`, or change other fields while marking → rules tests for every
identity, mutation-checked. A failed write blocking the booking from opening → unit test.

### Out of scope
"Mark all as read", deleting/clearing items — not in §4 (would be a new story).

### Approval
Approved under the standing approval of 2026-12-04 (D-007). Plan written 2026-12-18.

## Built
- `BellStore.markRead(bell, id)`; Firebase: `updateDoc(notifications/{bell}/items/{id}, { read: true })`.
- `NotificationsList`: an unread item's link also marks it read on tap/Enter (fire-and-forget; a failure leaves it
  unread and never stops the booking opening). Read items just open the booking.
- `firestore.rules`: `allow update` for the bell's person (`isOwner()` on `owner`, `isSelf(bell)` otherwise) when only
  `read` changes and it becomes `true`; the NTF-001 writer path (`validNotice`) is unchanged; `create` split out.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | rules `tests/rules/mark-read.test.ts` (only the bell's person marks read — customer hers, owner the owner's — for all 6 identities; only `read`, only to true; no un-reading, no other field, no wholesale replace), screen `src/notifications/mark-read.test.tsx` (tap an unread item → marked read + booking opens; a read item opens without a write; a failed write still opens it; by keyboard), e2e `e2e/mark-read.spec.ts` (bell "1 unread" → tap the item in the list → her booking page opens, the bell shows no count, the item is stored `read: true`, the list no longer says New; Android 360 px + iPhone) | pass |

Seen failing first (2026-12-18): unit 3 failed (markRead never called), rules 1 failed (nobody could mark read), e2e 2 failed
(bell stayed "1 unread"). **Mutations** (rules, each CAUGHT): anyone signed in marks read; `read` set to anything; other
fields may change.

Full local suite (2026-12-19, after the stop): `npm run check` 37 files / 307 tests passed (after a Prettier fix to the
new rules test); build ✓; worker 24 passed; generate + lint-plan + tool tests OK; rules (all) 36 files / 115 passed;
e2e full run 124 passed, 4 failed on iPhone: double-booking, hold-slot, request-booking (re-run 3× each on iPhone with
mark-read: **21/21 passed** — load flakiness) and owner-sign-in AC-1 (known Windows-WebKit-only failure, pre-existing,
passes in CI — see NTF-001 review).

## Verified
| Item | Evidence |
|---|---|
| AC-1 | tests above; screenshots `screenshots/NTF-002-{unread,opened,read}-iphone.png` (Android 360 px passed the same e2e) |
| ui: prototype | no bell list screen in the prototype (`#notifications` is push settings); unchanged NTF-001 list, "New" mark removed when read |
| ui: states | unchanged NTF-001 states; read/unread item styles |
| ui: 360 px / iPhone | e2e both projects |
| ui: keyboard / a11y | items are links; Enter marks read and opens (unit test) |
| data | rules in this PR; all identities tested; a single constant field (no transaction needed); no timestamp written; no personal data |
| process | READY at start, branch from `origin/dev` 770296c, plan under D-007, generate clean |

## Deviations
None.

## Stubbed
Nothing.

## Review fixes (PR #118 independent review: nothing must-fix)
- Added (test gap): `AC-1: a read item comes back unread when the same kind of booking change happens again (NTF-001
  refresh)` — guards the writer branch next to the new reader branch; mutation "no refresh of a read item" CAUGHT (4/4 rules mutants caught). Full suite after: check 307, rules 116, worker 24, build, plan OK; e2e 125 passed, iPhone hide-service + request-booking flaky (15/15 on re-run), owner-sign-in = known Windows-only.
- Not changed (nit): middle-click (desktop, new tab) opens the booking without marking read — `click` doesn't fire;
  phone-first app, tap and Enter are covered.
