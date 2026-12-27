# Implementation review: CX-002 Service menu
**Status**: In progress
**Branch**: story/CX-002-service-menu  ·  **Issue**: #49  ·  **PR**: —

## Plan

### Approach
The menu screen already exists (BKG-001, prototype `#menu`): category chips, services grouped by category with
duration and price, packages, the sticky "Pick a time" bar. CX-002 adds what C-079 approved: an optional
**description** per service, which the owner sets in her Services screen, and an explicit **Add to booking**
control on every service.

- **Menu row (AC-1, C-085 market practice)**: each service stays one large tap target (the whole row is the
  toggle button, as now and as salon apps do). Inside it: name, then "1 hr" duration, then the description (muted,
  wraps, shown only when there is one), and on the right the price over an **Add to booking** pill. Once picked,
  the pill reads **Added ✓** and `aria-pressed` is true. The tick circle is replaced by the pill. The button's
  accessible name still starts with the service name, so the existing selection flows and specs keep working. The
  selection logic (BKG-001: limits, packages that include a service, live totals) is unchanged.
- **No empty line (V-1)**: a service without a description renders no description element at all. The
  description is stored only when it has text: an emptied field deletes it (`deleteField()`), never `''`.
- **Owner (V-1)**: the Services form gains **Description (optional)**, with the hint "Up to 120 characters,
  shown on the menu." `checkService` refuses more than 120 characters ("Keep it to 120 characters or fewer.").
  Edit pre-fills it. The owner's list shows the description under the price so she can see what customers see.
- **Rules (V-1)**: `validService` allows an optional `description`. It must be a string of 1–120 characters and
  is not required (`hasOnly` gains it, `hasAll` is unchanged). Only the owner writes services (already the case).
  Everyone may read (the menu is public; a description is parlour copy, not personal data).

### Files
| File | Change |
|---|---|
| `firestore.rules` | `validService`: optional `description` string, 1–120 characters |
| `web-ui/src/owner/services/serviceStore.ts` | `Service.description?: string` |
| `web-ui/src/owner/services/checkService.ts` | `description` field in the form and its 120-character check |
| `web-ui/src/owner/services/OwnerServices.tsx` | Description field (add and edit); description shown in the owner's list |
| `web-ui/src/owner/services/firebaseServiceStore.ts` | read `description`; write it trimmed, or `deleteField()` when emptied |
| `web-ui/src/booking/firebaseMenuStore.ts` | read `description` (text only) |
| `web-ui/src/booking/MenuPage.tsx` | description line and the Add to booking / Added ✓ pill in each service row |
| `web-ui/scripts/sample-data.mjs` | short descriptions on some seeded services (others keep none, to show the no-empty-line case) |
| tests (below), `knowledge/clarification-index.md` (C-085) | |

### Data & rules
Reads `services` (public), `categories` and `packages` as now. The owner writes `services/{id}.description`
through the existing create/update paths. The show/hide path is unchanged. No transactions are needed: each write
is one owner field edit on one document, with no read-then-write.

### Tests (written first, seen failing)
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `tests/rules/service-menu.test.ts` | `AC-1:` | signed out, guest, customer and owner can all read a visible service with its description | rules |
| AC-1 | `src/booking/menu.test.tsx` | `AC-1:` | services grouped under their category with price, duration and description, and an "Add to booking" control on each; tapping it adds the service (Added ✓, pressed, total); axe | unit |
| AC-1 | `e2e/service-menu.spec.ts` | `AC-1:` | at 360 px Android + iPhone with seeded data: every category heading, each service with price, duration, description where seeded, and Add to booking; Add to booking → Added ✓ and "1 selected" | e2e |
| V-1 | `tests/rules/service-menu.test.ts` | `V-1:` | owner may create/update with a description of 120 characters and remove it; 121 characters, a number, or an empty string are refused; signed out, guest, customer and another customer cannot write it | rules |
| V-1 | `src/owner/services/services.test.tsx` | `V-1:` | the form has Description (optional); 121 characters → error, nothing saved; saved trimmed; edit pre-fills; emptied → removed | unit |
| V-1 | `src/booking/menu.test.tsx` | `V-1:` | a service without a description has no description line (no empty element) | unit |
| V-1 | `e2e/service-menu.spec.ts` | `V-1:` | the owner adds a description in her Services screen → the customer menu shows it; a service without one has no description line; 121 characters shows the error | e2e |

### States
Unchanged from BKG-001 / CX-013: loading skeleton, "Couldn't load the menu." with Try again, "No services yet"
when empty, success as above. Owner form: field error under Description.

### Risks
- **Existing flows pick services by a name that starts with the service name**: the row stays the toggle button,
  so the name still starts with it. The full e2e suite proves nothing broke.
- **Rules regressions for services**: the existing `services`, `edit-service` and `hide-service` rules tests run
  unchanged.
- **Long descriptions on a 360 px phone**: at most 120 characters, wrapping inside the row; checked on screenshots.

### Out of scope
Descriptions on packages (SET-005 has none); translations of descriptions (LNG stories); the home page's
"Popular" cards (CX-001); open-now badge (CX-003); offers (CX-004).

### Approval
Approved under standing approval D-007, 2026-12-27 (design approved by the person in C-079).

## Built
| Commit | What |
|---|---|
| `9680979` | Plan and tests first (unit, rules, e2e) |
| `a35c632` | Rules: optional `description`, text of 1–120 characters, owner only; owner Services form field (add, edit, remove) and list line; menu row with description and Add to booking / Added ✓; seeded descriptions on 3 services |

### Review fixes (independent reviewer agent, full story diff; no MUST)
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | SHOULD | The rules accepted a description of spaces only | `d.description.trim().size() >= 1`; `'   '` added to the refused values (rules test passes, 13/13 with the services, edit-service and hide-service tests) |
| 2 | SHOULD | The toggle changed its name to "Added ✓" as well as its pressed state, so screen readers said both | "Added ✓" is `aria-hidden`; the name stays "… Add to booking" (sr-only) and the pressed state says it was added. Unit test asserts the name; it failed first |
| 3 | NIT | `maxLength` 121 silently cut a long paste | 240, so the 120-character check names the problem |
| 4 | NIT | The customer menu store imported from the owner's store module | `descriptionOf` moved to `src/shared/description.ts` |
| 5 | NIT | The V-1 unit test rendered twice in one test | Split into its own test |
| — | NIT (not done) | Packages still use the tick, services the pill | Out of scope (packages are SET-005/BKG-001); noted for a later polish |
| — | NIT (not done) | No rules test that show/hide still works on a service with a description | The show/hide path never calls `validService`; covered by the hide-service rules tests passing |

## Proved
Red first. Unit tests (implementation not written yet): `3 failed | 36 passed (39)`. All three new tests failed for the
right reasons: no `service-description`, no "Description (optional)" field.
Rules and e2e, with the implementation set aside (parallel slot, `PARLOUR_PORT_BASE=auto`):
```
rules  × V-1: only the owner adds, edits or removes a description      (1 failed | 2 passed)
       The AC-1 read test and the refusals in "V-1: a description is text of at most 120 characters…" already held
       under the old rules (public read; every description refused); they guard against regressions
e2e    4 failed: AC-1 and V-1 on Android and iPhone ("toContainText" on the row; no Description field)
```
Green: unit `39 passed`; rules `19 passed` (service-menu plus the existing services, edit-service, hide-service and
parlour-data tests); e2e `18 passed` (service-menu, menu, services and edit-service on both phones).

## Where this stopped (27 Dec, 23:05, end of the work window)
- Done: plan, tests first, seen failing, implementation, green targeted runs, C-085, origin/dev merged.
- Review done and fixed (above).
- Next: `/verify-story` (§9 table, screenshots: add a CX-002 scenario to `e2e/evidence.spec.ts`), independent review
  agent, then the full suite in a slot and push, then the PR into dev. Nothing is pushed yet (no full suite run).
