# Implementation review: ACC-002 Owner signs out
**Status**: Done
**Branch**: story/ACC-002-owner-sign-out  ·  **Issue**: #11  ·  **PR**: —

## Plan

### Approach
- **Where**: an *Account* section at the bottom of the owner's Settings tab with **Sign out** and
  **Sign out everywhere** (prototype has no owner sign-out control yet; this follows the UI kit).
- **Sign out (AC-1, V-1)**: `signOut()` → `clearLocalData()` (terminate Firestore and clear its
  local IndexedDB cache, remove any `parlour:` keys from local/session storage) → `location.replace`
  to `/owner`. The full replace clears everything in memory; any admin URL reached with Back lands on
  the owner gate, which shows sign-in because there is no session.
- **Sign out everywhere (AC-2)** without a server SDK (no Cloud Functions on Spark, D-001):
  1. After confirming in a dialog, the app writes `users/{uid}.sessionsValidAfter = server time`.
  2. **Rules**: `isOwner()` now also requires that the session signed in **after** that cut-off
     (`request.auth.token.auth_time`). A lost phone is locked out of all admin data at once, even
     offline or tampered with.
  3. Every signed-in owner screen listens to `users/{uid}` and, when the cut-off moves past its own
     sign-in time, signs out, clears local data and shows "You were signed out on all devices." —
     immediately while online, well inside one minute.
  4. The phone that pressed the button is signed out too (its session is older than the cut-off) and
     the owner signs in again; recorded as the interpretation of "every other session".
- **Rules for `users/{uid}`**: the owner may update only `sessionsValidAfter`, only to the server time;
  `role` stays unwritable.
- Backend additions: `signOutEverywhere()`, `watchSessionCutoff(uid, onRevoked)`, `clearLocalData()`;
  fakes for tests. The gate provides the backend to owner pages via context.

### Files
| File | Change |
|---|---|
| `firestore.rules` | `isOwner()` with session cut-off; `users/{uid}` owner update of `sessionsValidAfter` |
| `web-ui/src/auth/{backend,firebaseBackend}.ts`, `src/test/fakeAuth.ts` | new backend methods |
| `web-ui/src/owner/{OwnerGate,OwnerAccount,pages}.tsx`, `src/app/reload.ts` | listener, account actions, replace navigation |
| `web-ui/src/owner/signout.test.tsx` | AC-1, AC-2, V-1 unit |
| `web-ui/tests/rules/sessions.test.ts` | cut-off and `users` write rules |
| `web-ui/e2e/owner-sign-out.spec.ts` | two devices, sign out everywhere |

### Data & rules
Writes `users/{uid}.sessionsValidAfter` (owner, own doc, server time). Reads `users/{uid}` (own).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: signing out ends the session and Back does not reopen admin pages` | unit + e2e |
| AC-2 | `AC-2: sign out everywhere ends every other session within one minute` | unit (listener) + rules (old sessions refused) + e2e (two browser contexts, ≤ 60 s) |
| V-1 | `V-1: cached admin data is cleared from the device on sign-out` | unit (clearLocalData before navigation, also on remote sign-out) |
| rules | `only the owner may move her own session cut-off, only to server time; role stays unwritable` | rules |

### States
Busy buttons while signing out; confirm dialog for "everywhere"; notice on the sign-in screen after a
remote sign-out.

### Out of scope
Customer sign-out (ACC-004/005).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- **Settings → Account** (`src/owner/OwnerAccount.tsx`): **Sign out** and **Sign out everywhere** (confirm
  dialog). Sign out = `signOut()` → `clearLocalData()` → `location.replace('/owner')`; errors keep the owner
  on the page with a message.
- **Session cut-off** (`firestore.rules`): `isOwner()` now also requires
  `auth_time * 1000 > users/{uid}.sessionsValidAfter` when set; the owner may update only
  `sessionsValidAfter`, only to `request.time`; `role` stays unwritable; users create/delete denied.
- **Listener** (`OwnerGate`): every signed-in owner screen watches `users/{uid}`; when the cut-off passes its
  sign-in time it signs out, clears local data and reloads to `/owner?signedout=all`, where the sign-in
  screen says "You were signed out on all devices." The listener acts only on server-confirmed snapshots.
- Backend: `signOutEverywhere`, `watchSessionCutoff`, `clearLocalData` (Firebase + fake); `replaceLocation`.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | `src/owner/signout.test.tsx` "AC-1: signing out ends the session and Back does not reopen admin pages"; `e2e/owner-sign-out.spec.ts` same title (Android 360 px + iPhone) | pass |
| AC-2 | unit "AC-2: sign out everywhere asks to confirm…", "AC-2: when another device signs out everywhere…", "AC-2: after the reload the sign-in screen still says why"; rules `tests/rules/sessions.test.ts` "AC-2: after sign out everywhere, owner sessions that signed in earlier are refused; a fresh sign-in works"; e2e "AC-2: sign out everywhere ends every other session within one minute" (two browser contexts, other device signed out in ~2–4 s) | pass |
| V-1 | "V-1: cached admin data is cleared from the device on sign-out, before leaving the page" (order signOut → clear → navigate); remote path asserts `clearLocalData` too | pass |
| rules | "only the owner may move her own session cut-off, only to server time; role stays unwritable" (all six identities) | pass |

All new tests were run before the implementation and failed (4/4 unit, 2/2 rules).

**Mutations** (each made a test fail, then reverted): rules without the cut-off clause; `hasAny` instead
of `hasOnly`; no `== request.time`; sign-out without `clearLocalData`; navigate before clearing;
"everywhere" skipping the write; gate without the listener; wrong notice text; revoke path without clearing.

## Verified
| Item | Evidence |
|---|---|
| AC-1, AC-2, V-1 | tests above |
| ui: matches prototype | prototype has no owner sign-out control yet; built from the UI kit (card, secondary/danger buttons, Dialog). `screenshots/` 16 images |
| ui: states | busy buttons; error message test ("a failed sign-out keeps the owner on the page with a message"); confirm dialog; notice; empty n/a |
| ui: 360 px Android + iPhone | e2e on both projects; screenshots light + dark |
| process: checks | `npm run check` 11 files / 70 tests; `npm run test:rules` 8 files / 29 tests; scaffold 5 / 9; build ok; e2e new spec 4/4 in three repeated runs |
| process: READY, branch, plan | issue #11 READY; branch from dev; plan approved under D-007; dev (with ACC-006) merged in before final runs |

## Deviations
- **The pressing phone is signed out too** ("every other session"): it is older than the cut-off, so it must
  sign in again. Recorded as the interpretation; the dialog says so.
- **Local only**: `e2e/owner-sign-in.spec.ts` AC-1 on the iPhone (WebKit) project fails on this Windows
  machine *also on unchanged `dev`* (Firestore "could not reach backend" after reload); it passes in CI
  (Linux). Not caused by this story.
- The e2e creates its own owner per test (emulator admin REST) so "sign out everywhere" never ends another
  test's session.

## Review fixes (PR #84)
| Finding | Fix | Proof |
|---|---|---|
| Must: "Sign out everywhere" hangs offline (updateDoc never rejects) | Fails fast if `navigator.onLine` is false; otherwise races the write against 12 s, then `terminate()` drops the queued write so it cannot land later. UI says "Couldn't reach the server, so no device was signed out…" with **Reload and try again**; Cancel disabled while busy | unit "AC-2: offline, sign out everywhere shows an error, signs nobody out and offers a reload"; mutations (no reload button; carrying on to sign out) fail it |
| Should: V-1 only proved with mocks | e2e "V-1: cached admin data is cleared from the device on sign-out": no `parlour:` keys, no `firestore/…` IndexedDB, Back shows no admin text | e2e pass on Android + iPhone, two runs |
| Should: double sign-out race on the pressing phone | "Everywhere" now replaces to `/owner?signedout=all`, the same target as the listener | AC-2 unit asserts the URL; mutation to `/owner` fails it |
| Should: whole-second boundary untested | rules test: `auth_time == cutoff` refused, `+1` allowed; comment in rules | mutation `>=` fails it |
| Note: late token result after unsubscribe | unsubscribe sets `fired = true` | code |

Re-run: `npm run check` 71 tests; `npm run test:rules` 30 tests; e2e new spec 6/6 twice. Notes not taken
(recorded): `pageshow` guard (Back already proved by e2e on both engines), announcing the pre-rendered
notice, suggesting a password change in the dialog (copy beyond this story).
