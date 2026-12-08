# Implementation review: ACC-004 Sign in with Google
**Status**: In progress — **blocked on C-012** (question for the person)
**Branch**: story/ACC-004-customer-google-sign-in  ·  **Issue**: #13  ·  **PR**: —

## Plan (draft — waiting on C-012)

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

### Open question — C-012 (blocks AC-2)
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
Not yet — waiting on C-012.
