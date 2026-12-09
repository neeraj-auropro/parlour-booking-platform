# Implementation review: SET-004 Hide a service
**Status**: Done
**Branch**: story/SET-004-hide-service  ·  **Issue**: #20  ·  **PR**: —

## Plan

### Approach
- On Settings → Services each service gets the prototype's **switch** ("Eyebrow threading shown"); off =
  hidden from customers, marked "Hidden". New UI-kit `Switch` (button `role="switch"`, `aria-checked`, token
  colours, 44 px target). The change is sent without waiting for the server (offline-safe, as SET-001/002).
- **"Customers can no longer book it"**: the customer menu and booking (BKG-001/002/003) do not exist yet.
  A shared `bookableServices()` (visible services in a category that still exists) is added in
  `src/booking/bookable.ts` with tests; BKG stories must offer only what it returns, and BKG-003's rules must
  refuse a booking for a hidden service (**C-023**).
- **"Existing bookings are unaffected"**: hiding writes only `services/{id}.visible`; bookings keep their own
  copy of the service (architecture: price snapshot) and are never touched — proved by a rules test.
- No rules change: SET-002's rules already allow the owner to update `visible` (bool).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected` | unit (screen + `bookableServices`) + rules + e2e |

### Out of scope
Edit (SET-003); customer menu / booking (BKG-001…003).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- UI kit `Switch` (`src/ui/Switch.tsx`): `role="switch"`, `aria-checked`, 44 px target, green track when on;
  knob uses page colour on green / muted text colour on grey so the off state is visible in dark mode.
- Services screen: a switch per service ("NAME shown"), "Hidden from customers" label, status
  "NAME is hidden from customers."; sent without waiting for the server; a refusal is reported.
- `src/booking/bookable.ts` `bookableServices()` — visible services in a category that still exists.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/owner/services/services.test.tsx` "AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected" (+ refusal message); unit `src/booking/bookable.test.ts` (hidden and orphaned services not bookable); rules `tests/rules/hide-service.test.ts` (only the owner hides; a signed-out reader sees it hidden; her existing booking is unchanged and still hers); e2e `e2e/hide-service.spec.ts` (hidden in the app → customers read `visible: false`) | pass |

Unit tests failed before the implementation. The rules test passed at once (SET-002's rules already allow
it); **mutations**: anyone signed in may hide (rules) fails it; `bookableServices` ignoring `visible` and an
inverted switch fail the unit tests.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-services` switch | `screenshots/` light + dark, Android + iPhone |
| ui: states / a11y | status message; refusal alert; axe on the screen with a hidden service; switch named per service |
| data | no rules change; bookings untouched (rules test) |
| process: checks | `npm run check` 119 tests; `npm run test:rules` 48 tests; e2e + evidence pass |

## Deviations
- **C-023**: "customers can no longer book it" is enforced by `bookableServices()` for the screens BKG-001/002
  will build; BKG-003's booking rules must also refuse hidden services. Proved here at the data level.
