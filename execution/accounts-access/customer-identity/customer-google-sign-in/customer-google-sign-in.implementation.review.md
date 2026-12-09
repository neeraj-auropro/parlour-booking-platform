# Implementation review: ACC-004 Sign in with Google
**Status**: Done
**Branch**: story/ACC-004-customer-google-sign-in  ·  **Issue**: #13  ·  **PR**: —

## Plan

### Approach
- **Me tab → `#sign-in`** (prototype): card "Rebook in two taps", **Continue with Google** (primary),
  **Continue as guest** (ghost → menu). On *Your details* the existing "Or sign in with Google" button opens
  the Google pop-up **in place** (no navigation), so closing the pop-up leaves the step, the typed details
  and the booking draft exactly as they were (V-1).
- **Sign-in**: if the visitor already has an anonymous guest session (D-008), `linkWithPopup(guest, Google)`
  upgrades it — **same uid**, so her guest bookings and details stay hers without copying anything. If that
  Google account already exists (`auth/credential-already-in-use`), sign in to it instead. With no guest
  session: `signInWithPopup`.
- **Name from profile (AC-1)**: `displayName` fills the Name field when it is empty.
- **Confirm the number (AC-2)**: after sign-in, if her guest details hold a phone, she sees "Is 98xxxxxx12
  your WhatsApp number?" → **Yes** writes `customers/{uid}` with `guest: false` (rules already require
  `guest == (provider == 'anonymous')`). Her history then shows her earlier guest bookings.
- Pop-up closed / blocked → quiet message "Sign-in was cancelled." on the same step; nothing lost.

### C-012 — answered 2026-12-09: option 1 (same phone only)
D-008 says earlier guest bookings are linked "by confirmed phone number". Without an SMS code (D-001: no
paid OTP) the app cannot prove a phone number belongs to the person typing it. If bookings were linked by
number alone, anyone who knows a customer's number could sign in with any Google account, type that number,
and see her booking history (names, services, times). Options:
1. **Same phone only (recommended)**: link the guest session on the same phone (above). Guest bookings
   made on another phone are not linked automatically; the owner can still see them all.
2. **By number, no proof**: links bookings from any phone — the privacy risk described above.
3. **Owner approves the link**: the customer asks, the owner confirms in her app — more work (new story).

### Files (for option 1)
| File | Change |
|---|---|
| `web-ui/src/auth/{backend,firebaseBackend}.ts`, `src/test/fakeAuth.ts` | `signInWithGoogle()` (link guest or sign in) |
| `web-ui/src/account/SignIn.tsx`, `src/app/routes.tsx` | `#sign-in` screen on the Me tab |
| `web-ui/src/booking/BookDetails.tsx` | Google button in place, name fill, confirm-number step |
| `firestore.rules` | none expected (customers rules from ACC-003 already fit) — confirmed by tests |
| tests | `src/account/signin.test.tsx` (AC-1, AC-2, V-1), `tests/rules/google-link.test.ts`, `e2e/google-sign-in.spec.ts` (Auth emulator's fake Google pop-up) |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: Continue with Google signs her in and fills her name from her profile` | unit + e2e |
| AC-2 | `AC-2: after signing in and confirming the number, her earlier guest bookings are in her history` | rules (same uid reads its bookings, other users cannot) + e2e |
| V-1 | `V-1: closing the Google pop-up returns to the same step without losing what she chose` | unit + e2e |

### Out of scope
Profile screen (ACC-005), booking history screen (CX-010), customers-only-own-bookings list rules (ACC-007).

### Approval
C-012 answered by the person on 2026-12-09 (option 1); plan approved under the standing approval of 2026-12-04 (D-007).

## Built
- **Me tab** (`src/account/MePage.tsx`, lazy chunk): prototype `#sign-in` — "Rebook in two taps", Continue
  with Google, Continue as guest (→ menu). Signed in → "Me" with a placeholder for the profile (ACC-005).
- **Your details**: "Or sign in with Google" opens the pop-up in place (no navigation); her Google name fills
  an empty Name field; the button is hidden once she is signed in with Google.
- **Linking (C-012 option 1)**: `signInWithGoogle()` upgrades a guest session with `linkWithPopup` (same
  uid), falls back to signing in to an existing Google account (`auth/credential-already-in-use`, nothing
  moved), or `signInWithPopup`. The Google name is read from the Google profile (linking does not copy it).
- **Confirm the number (AC-2)**: only after a same-phone upgrade, "Is 98765 43210 your WhatsApp number?" →
  "Yes, it’s mine" saves `customers/{uid}` with `guest: false` → "Your earlier bookings are in your account."
  "Not my number" saves nothing.
- Messages: "Sign-in was cancelled." (closed pop-up), pop-up blocked, network failure.
- `CustomerStore.loadDetails`; `formatPhone`. **No rules change** — ACC-003's rules already fit; proved below.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/account/google.test.tsx` "AC-1: Continue with Google on the Me tab…", "AC-1: on Your details, signing in with Google fills her name…", "AC-1: a name she already typed is not overwritten"; e2e `e2e/google-sign-in.spec.ts` "AC-1: Continue with Google signs her in and her name is filled in from her profile", "AC-1: on Your details, Google sign-in fills her name" | pass |
| AC-2 | unit "AC-2: a guest who signs in on the same phone confirms her number…", "AC-2: if she says the number is not hers…", "AC-2: guest bookings are never linked by phone number alone…"; rules `tests/rules/google-link.test.ts` (same uid reads her guest booking; confirms as `guest: false`; another Google account cannot read it, even querying by phone); e2e "AC-2: a guest who signs in on the same phone and confirms her number keeps her earlier guest bookings" (same uid before/after, not anonymous after, her ID token reads the earlier booking with HTTP 200, `guest: false` saved) | pass |
| V-1 | unit + e2e "V-1: closing the Google pop-up returns to the same step without losing what she entered" (URL, heading, name, phone, note kept) | pass |

Unit tests were run before the implementation and failed (8/8). The rules tests passed at once because no
rule change was needed; they are proved by mutations instead.

**Mutations** (each made a test fail, then reverted): prompt without a same-phone link; saving as
`guest: true`; no name fill; overwriting a typed name; closed pop-up treated as an error; navigating away on
sign-in; bookings readable by any signed-in user; `guest` flag unchecked in the rules.

## Verified
| Item | Evidence |
|---|---|
| ui: matches prototype `#sign-in` | `screenshots/*-1-sign-in.png` (title, copy, primary Google button, ghost guest link) |
| ui: states | loading skeleton; busy buttons; cancelled / blocked / network messages (unit); confirm step; success notice — screenshots 2–4 |
| ui: 360 px Android + iPhone, light + dark | e2e both projects; 16 screenshots |
| ui: keyboard / names / contrast | axe check on the Me tab (unit); all controls are buttons/links with names; token colours |
| data | no rules change needed (ACC-003 rules), rules tests for guest→Google, other account; server timestamps (`updatedAt`) |
| process: checks | `npm run check` 79 tests; `npm run test:rules` 33 tests; e2e 27 passed |

## Deviations
- **C-012**: guest bookings are linked only for the same phone (the person chose option 1 on 2026-12-09);
  D-008's "by confirmed phone number" now means "confirm the number of the guest session being upgraded".
- **No history screen yet** (CX-010): AC-2 is proved by the same account reading its earlier booking (rules
  + e2e with her real ID token), not by a list on screen.
- **ACC-002 e2e V-1** marked `test.slow()`: on WebKit/Windows the Back step pushed it past 30 s (page state
  was correct).
- Local only: `owner-sign-in` AC-1 on iPhone still fails on this Windows machine, as on `dev`; passes in CI.

## Review fixes (PR #85)
| Finding | Fix | Proof |
|---|---|---|
| Must: an existing Google account was switched to silently, leaving this phone's guest bookings out of view | `signInWithGoogle` no longer switches; on `auth/credential-already-in-use` she sees "This Google account is already set up. Bookings you made as a guest on this phone won’t show in it — the parlour still has them." with **Sign in anyway** / **Stay as guest** (`continueWithExistingGoogle`). Wording/behaviour raised as **C-014** | unit "AC-2: if her Google account already exists, she is warned…", "AC-2: choosing Sign in anyway…"; e2e "AC-2: a Google account that already exists is not switched to silently…" (real emulator, guest uid unchanged); mutation (switch silently) fails 2 tests |
| Should: "listener does not fire on link" untested | fake now behaves like Firebase (no listener event on link); pages update from the sign-in result | unit "AC-1: after linking on Your details she is saved as an account (guest: false)…"; Me heading assertion; mutations removing either `setUser` fail |
| Should: confirm step not announced | the question (and the existing-account warning) take focus; axe run on the confirm state | unit "AC-2: the confirm-number question takes focus…"; mutation fails |
| Should: iOS installed app (pop-ups) unverified | raised as **C-015** (needs Hosting + `authDomain` and a real-device check; deploy is pending the person's Firebase project, C-009) | — |
| Note: password-account email showed "check your connection" | own message for `auth/account-exists-with-different-credential` | unit; mutation fails |
| Note: name typed during the pop-up | name fill uses the field's current value | code |
| Note: "Not my number" | not a gate: on the same phone the bookings are already hers (same uid); "No" only skips saving the number as confirmed | recorded |
| Note: §7 lists rules tests for AC-1/V-1 | no rule applies to them (UI only); recorded as a deviation | — |

Re-run: `npm run check` 84 tests; e2e 25 passed (Google spec 10/10). Google V-1 e2e marked `test.slow()`
(Firebase detects a closed pop-up after several seconds on WebKit; page state was correct).
