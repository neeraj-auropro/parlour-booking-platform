# Implementation review: NTF-001 Notification bell
**Status**: Done
**Branch**: story/NTF-001-notification-bell  ·  **Issue**: #41  ·  **PR**: #115

## Plan

### Approach
- **One notice per booking change, written with the change.** There are no Cloud Functions (Spark), so whoever makes
  a booking change writes the bell item in the **same transaction or batch**: the customer's app for her actions,
  the owner's app for hers, the Worker's expiry job (BKG-011) for expiry. One module,
  `src/notifications/notices.ts`, says for each change who is told and what the item holds; every write path calls
  it (V-1).
- **Who is told** (C-050, market practice + `specs/system.md` notification rules): the *other* party — the person
  who acted sees the result on her own screen at once.

  | Change | Bell |
  |---|---|
  | requested (new request), accepted (she took a suggested time), cancelled, reschedule-asked | owner |
  | confirmed, declined, suggested, expired, done, no-show, reschedule-approved, reschedule-declined | customer |
- **Where**: `notifications/{bell}/items/{bookingId}_{kind}` (architecture data model). The customer's bell is her
  uid; the owner's bell is the fixed id `owner` (a customer's app cannot know the owner's uid, and `users` is
  private). Item = `{ bookingId, kind, date, start, at: server time, read: false }` — no names or numbers (C-017).
  `date`/`start` are the time the item is about (the suggested time for *suggested*, the asked time for the
  reschedule items). A repeated change of the same kind (only possible for reschedule asks/answers) replaces the
  earlier item with a fresh unread one, so a booking never shows twice for the same kind.
- **Bell UI**: a bell button with an unread badge at the top right of every customer screen (once she has a session,
  guest or Google) and every owner screen; it opens **Notifications** (`/notifications`, `/owner/notifications`), a
  list newest first ("Your booking is confirmed", "Sat 13 Dec · 4:30 PM", unread dot); each item opens the booking.
  Realtime listeners (`onSnapshot`), so items and count appear without refreshing (AC-1). The customer bell is a
  lazy chunk, so the customer screens' first paint never waits for Firebase.

### Files
| File | Change |
|---|---|
| `web-ui/src/notifications/notices.ts` (new) | kinds, bell per kind, item id, `writeNotice(tx or batch, …)`, item text |
| `web-ui/src/notifications/bellStore.ts`, `firebaseBellStore.ts` (new) | watch a bell: latest 30 items + unread count |
| `web-ui/src/notifications/Bell.tsx`, `NotificationsPage.tsx` (new) | badge button; list page with loading/empty/error |
| `web-ui/src/app/CustomerLayout.tsx`, `web-ui/src/owner/OwnerLayout.tsx` | top row with the bell |
| `web-ui/src/app/routes.tsx`, `web-ui/src/owner/pages.tsx` | `/notifications`, `/owner/notifications` |
| `web-ui/src/booking/requestBooking.ts`, `firebaseBookingStore.ts` | notice in the request / accept / cancel / reschedule transactions |
| `web-ui/src/owner/requests/firebaseRequestStore.ts`, `owner/booking/firebaseOwnerBookingStore.ts` | notice in confirm / decline / suggest / reschedule answers / done / no-show (done and no-show become transactions that read the booking) |
| `web-ui/src/shared/expireRequests.ts` | the expiry commit also writes the customer's *expired* item |
| `firestore.rules` | `notifications/{bell}/items/{id}` read by that bell's person; written only together with the change it reports |
| tests (below), `knowledge/clarification-index.md` (C-050, C-051) | |

### Data & rules
- **Read**: `notifications/owner/items` — owner only; `notifications/{uid}/items` — that uid only. Get and list.
- **Create/update** (any signed-in writer) only if the item is genuine: id is `{bookingId}_{kind}`; exactly the six
  fields; `at` is the server time; `read` false; the bell is the right one for the kind (`owner`, or the booking's
  `customerId`); `date`/`start` match the booking after the write; and the booking changed **in this same write**:
  the change's own server-time field equals `request.time` (`createdAt`, `confirmedAt`, `declinedAt`,
  `suggestedAt`, `acceptedAt`, `cancelledAt`, `expiredAt`, `doneAt`, `noShowAt`, `reschedule.requestedAt`,
  `rescheduledAt`); for a declined reschedule (no timestamp) the booking had a reschedule before the write and has
  none after, without moving. So nobody can invent, misdirect or duplicate a notice. Delete: never.
- **Transactions**: every notice is written inside the transaction/batch that makes the change (atomic: no change
  without its notice, no notice without its change). Done and No-show move to a transaction that reads the booking
  (for the customer and the time).
- **C-051 (technical)**: the rules guarantee every notice is genuine and at most one per change; that each change
  writes its notice is guaranteed by the single write helper and proved by V-1 tests on every write path. Making the
  booking rules *require* the notice would add a lookup to the request rule, already at the 10-lookup limit for a
  4-item request (C-037).

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/notification-bell.test.ts` | `AC-1:` | each bell is readable by its person only (signed out, guests, customers, owner); a notice paired with its change is allowed | rules |
| AC-1 | `src/notifications/bell.test.tsx` | `AC-1:` | badge shows the unread count and updates live; list, empty, loading, error states; item opens the booking | unit |
| AC-1 | `e2e/notification-bell.spec.ts` | `AC-1:` | customer requests → owner's bell shows 1 unread without refresh; owner confirms → customer's bell shows 1 unread; list text | e2e |
| V-1 | `src/notifications/writes.test.ts` | `V-1:` | every write path (request, accept, cancel, reschedule ask; confirm, decline, suggest, approve/decline reschedule, done, no-show) writes exactly one notice, to the right bell, in the same transaction | unit |
| V-1 | `tests/rules/notification-bell.test.ts` | `V-1:` | unpaired, wrong bell, wrong id, wrong time, phone clock, extra fields, delete — denied; one per change | rules |
| V-1 | `tests/rules/auto-expire.test.ts` | `V-1:` | expiry writes exactly one *expired* item to the customer; a second run writes none | emulator |
| V-1 | `e2e/notification-bell.spec.ts` | `V-1:` | after request + confirm, the owner bell has exactly 1 item and the customer bell exactly 1 for that booking | e2e |

### States
Bell: hidden with no session (customer); badge hidden at 0, "9+" above 9. Page: skeleton while loading; "No
notifications yet" empty state; error with Try again; list.

### Risks
- A write path forgetting its notice → V-1 write-path tests per path. A fake notice let in by the rules → V-1 rules
  tests, mutation-checked. Lookup limits per batch → the full request path is exercised in e2e.
- Layout change in the shared layouts (other stories in flight) → a minimal top row only.

### Out of scope
Marking read / clearing the count (NTF-002), push (NTF-003/004), reminders (NTF-005/006), the notification settings
screen (prototype `#notifications`, NTF-003).

### Approval
Approved under the standing approval of 2026-12-04 (D-007, recorded in memory). Plan written 2026-12-18.

## Built
- `src/notifications/notices.ts`: the 12 kinds, `bellFor` (owner bell `owner` for requested/accepted/cancelled/
  reschedule-asked, else the customer), `noticeId` (`{bookingId}_{kind}`), titles, "Sat 26 Dec · 4:30 PM",
  "5 min ago". `writeNotice.ts`: the one writer, used inside each change's transaction.
- Write paths: `requestBooking` (requested), `firebaseBookingStore` (accepted, cancelled, reschedule-asked),
  `firebaseRequestStore` (confirmed, declined, suggested, reschedule-approved, reschedule-declined),
  `firebaseOwnerBookingStore` (done, no-show — now transactions that read the booking), `expireRequests` (expired,
  same REST commit, `at` = REQUEST_TIME).
- Bell: `Bell.tsx` (link, badge "1"…"9+", name "Notifications, 3 unread", `aria-busy` while loading),
  `useBell` (live; Try again), `firebaseBellStore` (latest 30 by `at` + live unread count; single-field queries),
  `NotificationsList` (newest first, "New" on unread, opens the booking; skeleton, empty, error), pages
  `/notifications` and `/owner/notifications`; a `<header>` row with the bell in `CustomerLayout` (lazy
  `CustomerBell`, only with a session) and `OwnerLayout`.
- `firestore.rules`: `notifications/{bell}/items/{id}` — read by its person; create/update only with the change
  (`validNotice`, `changedNow`, `aboutTime`, `moveDeclinedNow`); never deleted.
- `knowledge/clarification-index.md`: C-050 (market practice), C-051 (technical).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | rules `tests/rules/notification-bell.test.ts` (each bell read only by its person, all 6 identities; a 4-item request with the owner's item in one write; confirm, cancel, suggest, declined move each with their item), screen `src/notifications/bell.test.tsx` (count appears and updates live on the same bell, "9+", opens the list; customer bell only with a session, on her uid; list newest first, "New", opens the booking; loading, empty, error + Try again; axe), e2e `e2e/notification-bell.spec.ts` AC-1 (owner's bell +1 when a customer requests, no reload; owner confirms → the customer's open page shows "Notifications, 1 unread"; both lists; Android 360 px + iPhone) | pass |
| V-1 | `src/notifications/writes.test.ts` (all 12 changes through the real stores and the expiry job: exactly one item, right bell, right time, in the change's own commit), rules V-1 (no item without its change; wrong bell / id / kind; two items for one change; phone clock, read, wrong time, extra field, missing field; no delete or edit), emulator `tests/rules/auto-expire.test.ts` V-1 (one *expired* item, server time = expiredAt, none on a second run), e2e V-1 (exactly one item per affected person; none to the one who acted) | pass |

Tests were seen failing first: writes 10/10 failed (no item written), bell test failed (modules missing), rules 6 failed / 8 passed
(the 8 denials already held under default-deny — proved meaningful by the mutations below).

**Mutations** (each made a test fail, then reverted). Unit: every item to the customer (4 failed); confirm writes no item;
cancel writes the wrong kind; expiry writes no item; bell never says the count (2); bell ignores later changes, i.e.
needs a refresh (2); no-show tells "done". Rules: an earlier confirm counts; any bell; any id; phone clock; anyone reads a
bell; any time; extra fields; anyone deletes — all 8 CAUGHT.

Commands and results (2026-12-18):
- `web-ui`: `npm run check` → lint 0 problems, Prettier clean, tsc clean, **36 files, 301 tests passed**; `npm run build` ✓.
- `npm run test:rules` (all) → **35 files, 113 tests passed**.
- `worker`: `npm run check` → **3 files, 24 tests passed**.
- e2e on the emulators, Android 360 px + iPhone: affected booking specs (request, confirm, decline, suggest, cancel,
  reschedule, mark done, auto-expire, double booking) **36/36 passed** with the items now written; the bell spec's
  first run failed 3 (test reading the count before the bell loaded; item order) — fixed with `aria-busy` and sorting,
  then **notification-bell 4/4 passed**.

## Verified
| Item | Evidence |
|---|---|
| AC-1 | tests above; screenshots `screenshots/NTF-001-{owner,customer}-{bell,list}-{android,iphone}.png` |
| V-1 | write-path, rules, emulator and e2e tests above; mutations caught |
| ui: prototype | the prototype has no bell screen (its `#notifications` is push settings, NTF-003); bell uses the prototype's bell icon and tokens at the top bar's right (C-050) |
| ui: states | bell: loading (`aria-busy`), none, count, 9+; list: skeleton, empty, error + Try again, list |
| ui: 360 px / iPhone | e2e on both projects; screenshots |
| ui: console / layout shift | bell row keeps its 48 px height from first paint; no app errors in e2e (only the emulator shutting down at the end) |
| ui: keyboard / a11y | bell is a link with an accessible name incl. the count; items are links; axe clean on bell and list; header landmark |
| ui: motion / contrast | no animation added; colours are existing tokens (FND-003 V-2) |
| data: rules in this PR | `firestore.rules` `notifications/{bell}/items/{id}` |
| data: identities | read and write checked for signed out, guest, other guest, customer, other customer, owner |
| data: transactions | every item written inside its change's transaction (done/no-show moved to transactions) |
| data: server time | `at == request.time`; expiry uses REQUEST_TIME |
| data: no personal data | items hold booking id, kind, date, start only; rules refuse extra fields |
| process | READY at start (`check-deps`), branch cut from `origin/dev` da5df3d, plan approved under D-007, generate clean |

## Deviations
None. Decisions: C-050 (market practice: who is told, bell placement), C-051 (technical: rules guarantee genuine/at most
one; the write helper guarantees one per change).

## Stubbed
Nothing. Marking read (the count going down) is NTF-002.

## Review fixes (PR #115 independent review: nothing must-fix)
- Fixed: switching to another person's bell (a uid change without sign-out) briefly showed the previous count →
  `useBell` keeps state with its bell; test `AC-1: switching to another person's bell never shows the previous count`
  (failed before the fix).
- Fixed: an expired *suggestion*'s item named the original time; now the suggested time, like its *suggested* item;
  test `V-1: an unanswered suggestion's expiry is about the suggested time` (failed before the fix).
- Accepted: a repeated move ask/answer on one booking refreshes its one item rather than adding a second — as decided
  in C-050 (the unread count is still right: the item becomes unread and newest again).
- Accepted: Done / No-show are now transactions (they read the booking for the item), so offline they fail at once
  with the screen's existing error instead of waiting; the interface already says they reject when offline.
- Not changed (pre-existing BKG-007/009 behaviour, out of scope): any refusal on confirm/suggest is reported as
  "expired".
- After the fixes: `npm run check` 36 files, 303 tests passed; worker 24 passed.
