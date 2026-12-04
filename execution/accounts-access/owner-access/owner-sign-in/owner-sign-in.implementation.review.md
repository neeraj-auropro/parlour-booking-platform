# Implementation review: ACC-001 Owner signs in
**Status**: Done
**Branch**: story/ACC-001-owner-sign-in  ·  **Issue**: #10  ·  **PR**: —

## Plan

### Approach
- **Auth layer** (`src/auth/`): an `AuthBackend` interface (watch the signed-in user, sign in with
  email + password, sign out, read the user's role) with a Firebase implementation
  (`onAuthStateChanged`, `signInWithEmailAndPassword`, `signOut`, `getDoc(users/{uid})`) and an
  `AuthProvider` React context exposing `{status, user, isOwner}`. Tests use a fake backend.
- **Owner gate** (`src/owner/OwnerGate.tsx`, in the lazy owner chunk): while auth or the role is
  loading → Skeleton; signed out → the owner sign-in screen; signed in **without** `role: 'owner'` in
  `users/{uid}` → redirect to the customer home and the owner pages are never rendered, so no admin
  data is loaded (AC-2, V-1: a session alone is not enough); owner → the owner layout and pages.
  Firebase is therefore only initialised inside the owner area, so customer pages never touch it.
- **Sign-in screen** (`src/owner/OwnerSignIn.tsx`) from the prototype `#owner-sign-in`: "Welcome
  back", "Only the owner's account can open this area.", email + password fields (UI kit), *Sign in*
  with loading state. Any credential error (`auth/invalid-credential`, `auth/wrong-password`,
  `auth/user-not-found`, `auth/invalid-email`) shows the same plain message — "Email or password is
  incorrect." — so it never reveals whether the email exists (V-2); other failures (network, too
  many attempts) get their own plain message. The prototype's *Continue with Google* button is not
  in this story (AC-1 is email + password) and is left out.
- **Stays signed in** (AC-1): Firebase web Auth keeps the session in IndexedDB (local persistence)
  until sign-out; proved end-to-end by reloading.
- **Rules**: `users/{uid}` readable only by that user (the owner reads her own role); no writes.
- **Playwright** (`@playwright/test` 1.65.2) is introduced because the UI checklist requires
  360 px Android Chrome and iPhone Safari checks: `npm run test:e2e` runs the emulators, seeds them,
  serves the app with emulator config and runs Chromium (Pixel 7) and WebKit (iPhone 14). CI runs it
  in App checks.

### Files
| File | Change |
|---|---|
| `firestore.rules` | `users/{uid}`: read by self only |
| `web-ui/src/auth/{backend,firebaseBackend,AuthProvider,errors}.ts(x)` | auth layer and error mapping |
| `web-ui/src/owner/{OwnerGate,OwnerSignIn}.tsx`, `src/app/routes.tsx` | gate + sign-in, `/owner` element |
| `web-ui/src/owner/owner.test.tsx` | AC-1, AC-2, V-1, V-2 unit tests (fake backend) |
| `web-ui/tests/rules/users.test.ts` | rules for `users/{uid}` with the harness |
| `web-ui/e2e/owner-sign-in.spec.ts`, `playwright.config.ts`, `scripts/e2e.mjs` | browser tests on emulators |
| `web-ui/package.json`, `tsconfig.node.json`, `eslint` globs, `.gitignore` | Playwright, `test:e2e` |
| `.github/workflows/ci.yml` | App checks: install Playwright browsers, run `test:e2e` once `firebase.json` exists |
| `CONTRIBUTING.md`, `README.md` | `npm run test:e2e` |

### Data & rules
Reads `users/{uid}.role` (own document only). No writes. Rules tests for all six identities.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: the owner signs in with email and password and the admin dashboard opens` (unit) and `AC-1: the owner stays signed in after reloading` (e2e, Android + iPhone) | unit, e2e |
| AC-2 | `AC-2: any other signed-in account opening an admin page sees the customer home and no admin page renders` (unit) + e2e with a non-owner account | unit, e2e |
| V-1 | `V-1: a session without the owner role in the database is not the owner` (unit: signed in, role missing/other → redirected) + rules test (`users/owner` readable only by the owner) | unit, rules |
| V-2 | `V-2: a wrong password and an unknown email show the same plain message` (unit, every credential error code; message never contains the email) + e2e wrong password | unit, e2e |
| data | `users/{uid} is readable only by that user and writable by no one` | rules |

### States
Loading (skeleton while auth/role resolve, button busy while signing in), error (plain message),
success (dashboard). Empty: n/a.

### Risks
| Risk | Caught by |
|---|---|
| Any signed-in user reaches admin | V-1 unit + rules |
| Email enumeration through messages | V-2 |
| Admin data fetched before the role check | AC-2 asserts owner pages never render for non-owners |
| Session lost on reload | AC-1 e2e |

### Out of scope
Sign out (ACC-002); owner-only writes (ACC-006); Google sign-in for the owner (not in this story).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built

| Commit | What |
|---|---|
| `620ec14` | `firestore.rules` (users read-own); `src/auth/{backend,firebaseBackend,useAuth,errors}`; `src/owner/{OwnerGate,OwnerSignIn}`; `/owner` route → OwnerGate; `src/test/fakeAuth.ts`; tests (unit, rules, e2e); Playwright config, `test:e2e`, evidence spec; CI e2e steps; docs; screenshots |

Differences from the plan: the auth state lives in a `useAuth(backend)` hook used by the gate
(no app-wide provider), so Firebase is only touched inside the lazy owner area; the shared fake
backend is `src/test/fakeAuth.ts` (also used by the shell tests, which now render owner pages as a
signed-in owner).

## Proved

### Failing first (2026-12-04)
- `src/owner/owner.test.tsx` — `Failed to resolve import "../auth/backend"`.
- `tests/rules/users.test.ts` — 2 failed (`Rules do not match the expected access`: deny-all rules);
  the write-denied test passed (it guards existing behaviour; proved by the rules mutation below).
- First runs after building also surfaced test-side issues, fixed: the fake backend dropped an event
  emitted before the lazy gate subscribed (made it replay the current user like Firebase); the
  loading test raced the router's fallback skeleton; shell tests needed a signed-in owner.

### Passing
- `npm run check` exit 0 — `Tests 48 passed (48)`.
- `npm run test:rules` exit 0 — `Test Files 4 passed (4)  Tests 13 passed (13)`.
- `npm run test:e2e` exit 0 — 6 passed: `[android]` and `[iphone]` × AC-1 (stays signed in after
  reload, no console errors), V-2 (wrong password message), AC-2 (other account → customer home).
- Evidence run (`EVIDENCE_DIR`) — 12 screenshots in `screenshots/`: Android 360 px and iPhone, light
  and dark, states sign-in / error / dashboard.

### Mutations (each reverted)
| Mutation | Result |
|---|---|
| any signed-in user counts as owner | 5 failed (V-1, AC-2) |
| role compared case-insensitively | V-1 failed (`Owner` case) |
| `auth/user-not-found` given its own message | V-2 failed |
| gate does not redirect non-owners | 5 failed |
| `users/{uid}` readable by anyone signed in | 3 rules tests failed |

## Verified

| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** | ✅ | unit `AC-1:` (sign in → dashboard; loading state) + e2e AC-1 on Android and iPhone (reload keeps the session) |
| **AC-2** | ✅ | unit `AC-2:` (customer home, no owner page/nav rendered) + e2e AC-2 |
| **V-1** | ✅ | unit `V-1:` ×4 roles + rules `V-1:` (owner role readable only by owner; nobody can write `users`) |
| **V-2** | ✅ | unit `V-2:` ×4 credential codes (same message, never the email) + other-failure messages + e2e |
| ui: matches prototype | ✅ | `screenshots/*` vs prototype `#owner-sign-in` (title, helper text, fields, primary button; Google button intentionally omitted — not in this story) |
| ui: loading / empty / error / success | ✅ | loading test; error + success screenshots; empty n/a |
| ui: 360 px Android + iPhone | ✅ | e2e projects `android` (360×780) and `iphone` (iPhone 14, WebKit) |
| ui: no console errors / layout shift | ✅ | e2e AC-1 asserts no console errors; skeleton then content, no shift observed in screenshots |
| ui: keyboard, accessible names, focus | ✅ | labelled fields and button (UI kit), submit by Enter via form; axe clean with landmarks |
| ui: reduced motion, contrast | ✅ | UI kit motion tokens (FND-004); token contrast (FND-003 V-2); dark screenshots |
| data: rules in the same PR | ✅ | `firestore.rules` users rule |
| data: rules tests for all identities | ✅ | `tests/rules/users.test.ts` (6 identities) |
| data: transactions / server timestamps | ✅ | n/a — read-only story |
| data: no personal data public | ✅ | `users/{uid}` readable only by its owner |
| Process rows | ✅ | `🟢 S1 READY ACC-001`; branch from `dev` after FND-008; D-007; tests first; check/build/rules/e2e pass |
| PR template, `Closes #10`, CI green | ⏳ | at merge |
| `/review-pr` | ⏳ | at review |

## Review fixes (PR #81)

Independent review: no code blockers (the "blocking" item was the PR policy's unticked review boxes,
expected before review); three should-fix, all fixed, plus notes:

| Finding | Fix | Proved by |
|---|---|---|
| With D-008 an anonymous guest session would be redirected from `/owner` forever, so the owner on her own phone could never reach sign-in | the gate treats an anonymous session as "no account" → sign-in screen; its role is never looked up. **Interpretation recorded:** AC-2's "any other account" means a real (non-anonymous) account; an anonymous guest session is not an account (D-008) | `AC-2: an anonymous guest session (D-008) is not an account — the owner still gets the sign-in screen` |
| Role lookup failing (offline) silently sent the real owner to customer home | new `error` state: "Couldn't check your account." + *Try again* (re-reads the role); never treated as owner or non-owner | `V-1: if the role cannot be read, an error with Try again shows…` |
| `auth/invalid-login-credentials` (older SDK code) fell through to the connection message | added to the credential codes (same plain message) | V-2 test list |
| Empty submit made a network call | client check: "Enter your email and password.", no call | `V-2: submitting empty fields asks for them without calling sign-in` |
| e2e `toHaveURL(/\/$/)` too loose | exact customer-home URL | e2e AC-2 |

**CI caught the owner chunk at 556 kB** (Firebase Auth + Firestore) → Vite's chunk-size warning failed the scaffold AC-1 "zero warnings" check. Fixed in `vite.config.ts` with Rolldown `codeSplitting` groups: `firebase-auth` (107 kB) and `firebase-core` (444 kB, incl. Firestore) are separate chunks, still reached only from the lazy owner area (FND-005 V-1 test passes); `OwnerGate` chunk is now 4 kB.

After the fixes: `npm run check` → `Tests 52 passed (52)`; `npm run test:e2e` → 6 passed (Android +
iPhone). Not changed: e2e runs on the dev server (a production-build e2e path can come with
deployment); no Playwright browser cache in CI (≈1–2 min, accepted).

## Deviations
Playwright (and `npm run test:e2e`, CI e2e steps) introduced here because the UI checklist requires
phone-size browser checks; the prototype's *Continue with Google* for the owner is not built (not in
this story).
