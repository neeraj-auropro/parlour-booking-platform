# Implementation review: SET-005 Manage packages
**Status**: Done
**Branch**: story/SET-005-manage-packages  ·  **Issue**: #21  ·  **PR**: #94

## Plan

### Approach
- **Owner screen** Settings → **Packages** → `/owner/settings/packages` (prototype `#owner-packages`): one card
  per package (name, package price, what is included, total time, the saving) and **Add a package**: Name,
  Package price (₹), and a checklist of existing services with a live summary ("Full price ₹2,200 · 2 hr 15 min
  · customers save ₹300"). Sent without waiting for the server; a refusal is reported; focus returns.
- **What customers see (AC-1)**: the customer menu is BKG-001 (placeholder today). A shared pure
  `packageView(pkg, services, categories)` in `src/booking/packages.ts` gives the included services, total
  minutes, full price and saving, and whether customers may see it. BKG-001 must show packages through it
  (C-027).
- **V-1**: a package is shown to customers only if every included service is bookable (`bookableServices`:
  shown, category exists, service exists). Otherwise it is hidden too, and the owner's card says why: "Hidden
  from customers: includes Hair spa, which is not on the menu."
- **Data**: `packages/{id}` = `{ name 1–60, price int 1–5,00,000, serviceIds: 2–10 service ids, order int ≥ 0,
  visible bool }`. The owner form needs at least 2 services ("bundle several services") and a package price
  below the services' full price, so there is a saving (C-028). The form ticks each service at most once
  (repeating one is open, C-029); the rules do not check list items.
- **Rules**: create/update need `validPackage`; delete owner-only; read public (unchanged).

### Files
| File | Change |
|---|---|
| `firestore.rules` | `validPackage`; packages create/update/delete |
| `web-ui/src/booking/packages.ts` | `Package` type, `packageView`, `duration` text |
| `web-ui/src/owner/packages/{packageStore,firebasePackageStore,checkPackage}.ts`, `OwnerPackages.tsx` | screen + store |
| `web-ui/src/owner/pages.tsx`, `src/app/routes.tsx` | Settings row and lazy route |
| `web-ui/scripts/sample-data.mjs` | sample packages use `serviceIds` and save money (placeholders, C-008) |
| tests | `packages.test.ts`, `owner/packages/packages.test.tsx`, `tests/rules/packages.test.ts`, `e2e/packages.spec.ts` |

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: the owner creates a package from existing services with a package price → customers see what is included, the total duration and the saving` | unit (view + screen) + rules + e2e |
| V-1 | `V-1: a package whose included service is hidden is hidden too, with a note shown to the owner` | unit (view + screen) + e2e |

### States
Loading skeleton; load error with retry; empty ("No packages yet"); fewer than 2 bookable services → a note
and Add disabled;
field errors; status on add; alert on refusal.

### Risks
Saving computed from stale prices (the view always uses the live services); a removed service (treated as not
bookable → hidden, named "a removed service").

### Out of scope
Editing, hiding or deleting a package, and repeating a service in one package (not in §4 — C-029); the
customer menu (BKG-001); booking a package (BKG stories).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Settings → **Packages** → `/owner/settings/packages` (`src/owner/packages/OwnerPackages.tsx`, lazy owner chunk):
  a card per package (name, price, included services in her order, "2 hr 15 min · customers save ₹260", and
  "Hidden from customers: includes Hair spa, which is not on the menu." when V-1 applies). **Add a package**:
  Name, Package price (₹), "Services included" checklist (only services customers can book), live summary
  "Full price ₹2,160 · 2 hr 15 min · customers save ₹260"; errors per field (cleared as she edits), focus to
  the first error; saved without waiting for the server; "Added …" status; refusal alert; focus back to Add.
  Empty state; fewer than 2 bookable services → "Add at least 2 services to the menu first." and Add disabled.
- `src/booking/packages.ts`: `Package`, `packageView` (items, minutes, fullPrice, saving ≥ 0, shown,
  hiddenBecause — via `bookableServices`), `formatMinutes`.
- `packageStore.ts` / `firebasePackageStore.ts` (live packages, services, categories; `add`).
- Rules: packages create/update need `validPackage` (name 1–60, price int 1–5,00,000, 2–10 serviceIds, order
  int ≥ 0, visible bool, nothing else); delete owner-only. Sample packages now use `serviceIds` (placeholders).

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/booking/packages.test.ts` "AC-1: the owner creates a package … the saving" (+ live prices, saving never below 0); unit `src/owner/packages/packages.test.tsx` (same title: created in the app, card shows included/time/saving; field errors; a single service is not a package); rules `tests/rules/packages.test.ts` (owner creates, signed-out reader gets it; signed out, guest, customer, other customer refused; malformed refused); e2e `e2e/packages.spec.ts` (created in the app; customer-readable data → included, 2 hr, ₹300 saving) | pass |
| V-1 | unit view "V-1: …" (hidden service, deleted category, removed service, switched-off package); unit screen "V-1: …" (note on the owner's card; hidden services not offered); e2e "V-1: …" (service hidden → owner note, customer view not shown; restored) | pass |

Tests failed before the implementation (modules missing; rules test failed on the old rules). **Mutations**
(each failed a test): package shown despite a hidden service; negative saving; only `visible` checked (deleted
category); minutes not summed; removed service unnamed; price equal to full price allowed; 1 service allowed
(survived at first → test added); hidden services offered; note not rendered; Add enabled with 1 service;
rules without the 2-service minimum, with any number price, without `hasOnly`, without `validPackage`.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#owner-packages` | `screenshots/` list, form with error, form with summary; light/dark; Android/iPhone |
| ui: states / a11y | skeleton; load error + retry (unit); empty; field errors (group description for services); status; refusal; axe with the form open |
| data | rules tests for every identity; no personal data; single-document create needs no transaction |
| process: checks | `npm run check` 156 tests, lint/format/typecheck clean; build ok; `npm run test:rules` 59 tests; packages e2e pass on android and iphone |

## Deviations
- **C-027**: "customers see …" is proved through `packageView()`; the customer menu (BKG-001) must show packages
  only through it, with live prices, and hide those it marks not shown.
- **C-028** (decided, D-007): a package needs at least 2 services and a price below their full price.
- **C-029** (open): editing/hiding/deleting a package and repeating a service in one package (e.g. "Gold facial
  ×2") are not in §4 and were not built.
- **V-1 at rules level**: story §7 lists a rules test for V-1, but V-1 is decided where packages are shown
  (`packageView`), so hiding a service never needs a package write and nothing in the rules can express it.
  V-1 is proved by unit and e2e tests; the rules tests cover AC-1's write and read access.
- An older rules test (`parlour-data.test.ts`) now seeds a well-formed package.

## Review fixes
Independent review of PR #94:
1. A ticked service hidden or removed elsewhere while the form is open is no longer silently dropped from the
   saved package: the save stops, unticks it and says "A service you ticked is no longer on the menu. Check the
   list and save again." Test added.
2. `packageView` hides a package with fewer than 2 usable services (malformed or old data) — never an empty
   package. Test added.
3. A package whose services got cheaper so it no longer saves anything is hidden, with a note on the owner's
   card (C-028 updated). Test added.
4. V-1 at rules level recorded as a deviation (above).
5. Nits: old refusal cleared when Add opens; `aria-invalid` removed from the fieldset (description and focus
   remain); plan text corrected; PR number filled in.
