# Implementation review: CX-002 Service menu
**Status**: Done
**Branch**: story/CX-002-service-menu  ·  **Issue**: #49  ·  **PR**: —

## Plan

### Approach
The menu screen already exists (BKG-001, prototype `#menu`): category chips, services grouped by category with
duration and price, packages, the sticky "Pick a time" bar. CX-002 adds what C-079 approved: an optional
**description** per service, which the owner sets in her Services screen, and an explicit **Add to booking**
control on every service.

- **Menu row (AC-1, C-087 market practice)**: each service stays one large tap target (the whole row is the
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
| tests (below), `knowledge/clarification-index.md` (C-087) | |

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

### Second independent review (28 Dec, full story diff after merging origin/dev; no MUST)
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | SHOULD | The spaces-only menu test would pass without the guard (the old code showed no description at all) | The test now also shows a real description on another service; new `src/shared/description.test.ts` for `descriptionOf`. Both fail with the guard removed (mutation run), pass with it (44/44) |
| 2 | NIT | When added, the pill reads "Added ✓" but the name ends "Add to booking" (label in name for voice control) | Kept: the earlier review chose one stable name plus `aria-pressed`; recorded as a trade-off |
| 3 | NIT | The row's accessible name includes the whole description | Kept: the existing specs and flows find rows by a name starting with the service name; moving the description to `aria-describedby` is a later polish |
| 4 | NIT | `maxLength` ×2 needed a comment | Comment added |
| 5 | NIT | No rules test for the 1-character lower limit | Added 1 and 120 characters as allowed (rules 139/139) |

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

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| AC-1 proved by a named test | ✅ | `e2e/service-menu.spec.ts` (Android 360 px + iPhone): "AC-1: services are grouped by category with price, duration and description, and Add to booking on each" (category regions, Fruit facial 1 hr ₹900 with its description, Add to booking on every row, tap → Added ✓ and "1 selected"). Unit `menu.test.tsx` "AC-1:" (grouping, price, duration, description, pressed state, accessible name, axe). Rules `service-menu.test.ts` "AC-1:" (all six identities read) |
| V-1 owner-only description of at most 120 characters; no empty line | ✅ | Rules "V-1: only the owner adds, edits or removes a description" and "V-1: a description is text of at most 120 characters, never empty or another type" (121 chars, `''`, spaces only, number, boolean, list, map refused). Unit `services.test.tsx` "V-1:" (add, edit, remove; 121 refused, nothing saved) and `menu.test.tsx` "V-1:" ×2 (no description element; spaces only → none). e2e "V-1: the owner adds and removes a short description…" on both phones |
| Matches the prototype screen | ✅ | `#menu` rows with the description and the pill (C-079, C-087). Screenshots `screenshots/*-{1-menu,2-descriptions,3-added,4-owner-field,5-owner-too-long}.webp`, both phones, light and dark |
| Loading, empty, error, success states | ✅ | unchanged from BKG-001/CX-013 (skeleton, "Couldn't load the menu." + Try again, "No services yet"; their tests pass); success with and without a description (screenshots, unit); owner field error (screenshot 5, unit, e2e) |
| 360 px Android Chrome and iPhone Safari | ✅ | both Playwright projects pass `service-menu.spec.ts`, `menu.spec.ts`, `services.spec.ts`, `edit-service.spec.ts`; screenshots for both |
| No console errors; no layout shift | ✅ | the description is part of the row from the first render (no late insert); no console errors from the menu in the runs |
| Keyboard; accessible names; focus visible | ✅ | the row stays one `button` with `aria-pressed`; name "<service> … Add to booking" in both states ("Added ✓" is `aria-hidden`); description field labelled with its hint as description; axe clean (unit) |
| Reduced motion; contrast AA light/dark | ✅ | no new motion; description uses `text-muted`, pill uses the primary pair, both token pairs proved AA by FND-003 V-2 |
| Firestore rules updated in the same PR | ✅ | `validService` in `firestore.rules` |
| Rules tests for the five identities | ✅ | `service-menu.test.ts` covers signed out, guest, another guest, customer, another customer and owner; full rules suite 139/139 |
| Transactions | n/a | each change is a single owner field edit on one document, with no read-then-write |
| Server timestamps | n/a | no timestamps written |
| No personal data public | ✅ | a description is parlour copy (seeded placeholders); no names or numbers |
| Issue READY when work started | ✅ | `check-story-dependencies.py --story CX-002` → `🟢 S4 READY   CX-002   service-menu` |
| Branch name, cut from latest dev | ✅ | `story/CX-002-service-menu` from `origin/dev`; latest `origin/dev` (239d706) merged in and re-tested |
| Plan written and approved before coding | ✅ | Plan above, approved under D-007 (design C-079) |
| Every AC/V has a test seen failing | ✅ | Proved → red runs (unit 3, rules 1, e2e 4 on both phones) |
| `npm run check` + build pass locally, rules tests | ✅ | Full suite below |
| No changes outside scope | ✅ | decision C-087; packages keep the tick (noted) |
| Review complete, Status Done | ✅ | this file |
| PR template, Closes #49, CI green | see PR | |
| Reviewed with /review-pr | see PR | |

## Full local suite (28 Dec, parallel slot 3, `PARLOUR_PORT_BASE=auto` → 20760, origin/dev 239d706 merged)
| Step | Result |
|---|---|
| lint (zero warnings), typecheck, build | pass |
| unit | `542 passed, 3 failed (545)` while three suites shared the machine: the 3 were 5-second timeouts in untouched files (categories, packages, rules); run alone `34 passed (34)`. The CX-002 unit tests pass |
| rules | `47 files, 139 passed (139)` |
| e2e (both phones) | `189 passed, 7 failed` in the full run. Alone: home (android) 3 passed, double-booking (iphone) 1 passed, google-sign-in (iphone) 5 passed, hide-service (iphone) 1 passed, pending-requests (iphone) 3 passed; the CX-002 evidence shot (iphone light, menu still loading at 5 s) passed after the wait was raised to 15 s, with `service-menu.spec.ts` 2 passed on iPhone. owner-sign-in AC-1 (iphone) still fails alone: the known Windows-WebKit "rewinding of the data stream" failure that passes on CI Linux. `service-menu.spec.ts` passed on both phones in the full run |
| scaffold | 7 of 9 pass. AC-1 fresh clone and V-3 tooling run the whole unit suite inside them, and each run hit one 5-second load timeout in a different untouched test (`544 passed, 1 failed`: services "add a service" AC-1 in one run, slots-page CX-013 in the other). Both pass alone (`36 passed`). Load came from three suites sharing the machine; CI runs scaffold on Linux |
| generate (no diff), lint-plan, test-tools | no diff beyond this story; `Plan lint passed: 68 stories`; `OK` |

## CI fix (28 Dec)
The first CI run (Linux) failed `e2e/service-menu.spec.ts` V-1 on Android, on both attempts: the menu never showed the
saved description. Cause: the owner's save is sent without waiting for the server (offline-first, as SET-002/003), and
the test reloaded the page at once, dropping the write still in flight (the Windows runs were slow enough to finish it).
The test now polls the stored document before leaving the page (same pattern as `edit-service.spec.ts`). After the fix,
locally: service-menu, menu, services and edit-service ran twice each on both phones, `36 passed`.
