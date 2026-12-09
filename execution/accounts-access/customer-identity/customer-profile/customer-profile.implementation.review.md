# Implementation review: ACC-005 Customer profile
**Status**: Done
**Branch**: story/ACC-005-customer-profile  ·  **Issue**: #14  ·  **PR**: —

## Plan

### Approach
- **Me tab, signed in with Google** → prototype `#profile`: avatar initial, her name and Google email,
  **Name** and **Phone (WhatsApp)** fields pre-filled from `customers/{uid}` (Google name if none saved),
  **Save**, a link to **My bookings**, and **Sign out** (customer sign-out: ends the session, clears cached
  data, back to the Me tab — left over from ACC-002's scope note).
- **One source of truth (AC-1)**: her name and number live only in `customers/{uid}`; nothing copies them.
  Every place that shows them reads that document: the profile, the **Your details** step (now pre-filled
  for a signed-in customer), and the owner's screens. The owner's customer/booking screens do not exist yet
  (ADM/BKG stories); **C-017** records that they must read `customers/{uid}`, never a copied name. The owner's
  view is proved at the data level: with the owner's own sign-in she reads the updated name.
- Same checks as booking: name 1–60 characters, Indian mobile number (shared `checkName` / `checkPhone`).
- **V-1**: rules already allow a customer to write only her own `customers/{uid}`, only
  `name, phone, guest, updatedAt`, and nobody writes `users/{uid}.role`. New tests prove it for this story,
  including direct writes with her real ID token in the e2e.
- **"Preferences"**: not defined anywhere (the prototype links to a separate Notifications screen) —
  **C-018**, question for the person; not built here.

### Files
| File | Change |
|---|---|
| `web-ui/src/account/Profile.tsx`, `MePage.tsx` | profile screen for signed-in customers |
| `web-ui/src/booking/BookDetails.tsx`, `phone.ts` | pre-fill from her saved details; shared `checkName` |
| `web-ui/src/account/profile.test.tsx` | AC-1, V-1 (UI), states |
| `web-ui/tests/rules/profile.test.ts` | AC-1 (owner reads the change), V-1 |
| `web-ui/e2e/profile.spec.ts`, `e2e/evidence.spec.ts` | AC-1, V-1 end to end; screenshots |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: she edits and saves her profile and the change shows everywhere her name appears, including the owner's view` | unit + rules + e2e |
| V-1 | `V-1: a customer can never change her own role or another customer's profile` | rules + e2e (direct writes with her token) |

### States
Loading skeleton; inline field errors; saving (busy); saved notice; save failed message; sign-out failure.

### Out of scope
Notification preferences (NTF stories / C-018); booking history list (CX-010); owner screens (ADM/BKG).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- **Profile** (`src/account/Profile.tsx`, on the Me tab when signed in with Google): avatar initial, name,
  email; Name and Phone fields from `customers/{uid}` (Google name if nothing saved); Save with the booking
  rules (shared `checkName` / `checkPhone`); "Saved."; My bookings link; Sign out (session ended, cached data
  cleared, back to Me).
- If her saved details can't be loaded: "Couldn't load your profile." with Try again — never a form that
  could overwrite saved details with stale ones (found by the e2e on WebKit).
- **Your details** pre-fills empty fields from her saved details when signed in — same document.
- No rules change: ACC-003's customers rules already allow only her own `name, phone, guest, updatedAt`.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/account/profile.test.tsx` "AC-1: she edits and saves her profile and the change shows everywhere her name appears, including the owner’s view" (+ Google name start, invalid details, save failure, load failure); rules `tests/rules/profile.test.ts` (she saves her own; the owner reads the new name); e2e `e2e/profile.spec.ts` (save → reload → profile and booking step show it → the owner's own ID token reads the new name and number) | pass |
| V-1 | unit "V-1: the profile saves only her own details — never a role or another field"; rules "V-1: a customer can never change her own role or another customer’s profile"; e2e V-1 (her own ID token: PATCH users/{uid}.role → 403; PATCH another customer → 403) | pass |

Unit tests failed before the implementation (6/6, then the load-failure test 1/1). Rules tests passed at once
(no rule change needed); proved by mutations.

**Mutations** (each failed a test, then reverted): saving `guest: true`; showing the form after a load error;
no pre-fill on Your details; header name not updated after save; customers update allowed for any signed-in
user; users/{uid} writable by herself.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#profile` | `screenshots/` 12 images (avatar, name/email, phone field, My bookings, Sign out) |
| ui: states | skeleton; field errors (screenshot 2); saving; "Saved." (screenshot 3); save failed; load failed + Try again |
| ui: 360 px Android + iPhone, light + dark | e2e both projects; screenshots |
| ui: a11y | axe on the profile (unit); labelled fields; status/alert regions |
| data | rules tests all identities; server timestamp `updatedAt` |
| process: checks | `npm run check` 91 tests; `npm run test:rules` 40 tests; e2e 28 passed |

## Deviations
- **C-017**: the owner's customer and booking screens do not exist yet; they must read `customers/{uid}`
  (never a copied name) so AC-1 keeps holding. The owner's view is proved at the data level here.
- **C-018**: "preferences" are not defined (question for the person); not built.
- Customer **Sign out** added to the profile (prototype `#profile`; ACC-002 left customer sign-out to the
  customer stories).
- e2e: the emulator Google window's sign-in button is now clicked with `dispatchEvent` (the window closes
  mid-click on WebKit); AC-1 profile e2e marked `test.slow()`. Local WebKit/Windows still loses the
  emulator connection after some reloads (same as `owner-sign-in` AC-1); CI is the judge.

## Review fixes (PR #87)
| Finding | Fix | Proof |
|---|---|---|
| Should: a guest number she declined was pre-filled and one Save would claim it | Profile and Your details do not pre-fill a phone saved with `guest: true` | unit "V-1: a guest number she did not confirm is not offered as her account number"; mutation fails it |
| Should: developer placeholder "Your profile arrives with ACC-005." still reachable above the confirm prompt | removed; while a confirmation is pending the Me tab shows "Welcome" and the prompt | ACC-004 unit asserts no placeholder |
| Note: profile flashed before the confirm prompt | profile shown only once sign-in has finished (`!google.busy`) | code |
| Note: "Saved." stayed after further edits | cleared on edit | unit "AC-1: “Saved.” goes away once she edits again" |
| CI: AC-1 unit test raced the lazy booking step (old page still on screen) | waits for "Your details" first, then both fields | 3 repeated runs; prefill mutation fails it |

Not changed (recorded): focus after save (status region announces; same as booking step); `user.name` in the
load effect's dependencies (nothing changes it while she edits). C-017 and C-018 go to the person.
