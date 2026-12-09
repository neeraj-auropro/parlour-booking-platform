# Implementation review: SET-001 Manage categories
**Status**: Done
**Branch**: story/SET-001-manage-categories  ·  **Issue**: #17  ·  **PR**: —

## Plan

### Approach
- The prototype has no category screen; built from the UI kit. Owner **Settings** becomes a hub: a
  **Categories** row (this story) above the Account section (ACC-002). `/owner/settings/categories` lists
  categories in `order`, each with **Rename**, **Move up / Move down** and **Delete**; **Add a category** at
  the bottom. Layout is a single readable column that works at phone, tablet and laptop widths (C-013).
- **Live data**: the list listens to `categories` ordered by `order`; changes appear at once for everyone
  who reads them. Customers' menu screen is BKG-001; AC-1 "customers see the new order immediately" is
  proved at the data level (a signed-out reader gets the new order right after the owner's change).
- **Reorder** swaps two `order` values in one batch (both or neither). **Add** appends with the next order.
- **Delete (AC-2)**: before deleting, count services in that category that are still shown
  (`visible == true`); if any, explain "Move or hide its N services first." and do not delete. Owner-only
  data (ACC-006), so this check is in the app; the rules additionally validate category documents.
- **Rules**: `categories` writes stay owner-only and now must be `{ name: 1–40 chars, order: integer ≥ 0 }`.

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: she adds, renames or reorders a category and the list shows the new order at once` (unit) · `AC-1: after the owner reorders, customers read the new order immediately` (rules) | unit + rules |
| AC-2 | `AC-2: a category with services showing cannot be deleted until they are moved or hidden` | unit |
| rules | `category documents must be a name of 1–40 characters and a whole-number order` | rules |

### States
Loading skeleton; empty ("No categories yet"); load error + Try again; inline name errors; busy buttons;
save error message.

### Out of scope
Services (SET-002…004); customer menu (BKG-001).

### Approval
Approved under the standing approval of 2026-12-04 (D-007).

## Built
- Settings hub (`src/owner/pages.tsx`): **Categories** row, then Account. `/owner/settings/categories`
  (`src/owner/categories/OwnerCategories.tsx`): live list in order; Move up / Move down (batch swap);
  Rename (inline); Delete (blocked while services are showing, otherwise confirm dialog); Add a category.
- `categoryStore.ts` / `firebaseCategoryStore.ts` (live `onSnapshot` ordered by `order`; count of visible
  services with an aggregation query).
- Rules: categories must be `{ name: 1–40 characters, order: integer ≥ 0 }`, owner-only writes.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | unit `src/owner/categories/categories.test.tsx` "AC-1: she adds, renames or reorders a category and the list shows the new order at once" (+ name validation); rules `tests/rules/categories.test.ts` "AC-1: after the owner reorders, customers read the new order immediately"; e2e `e2e/categories.spec.ts` "AC-1: … customers see the new order immediately" (owner adds and moves a category in the app; a signed-out query returns the new order) | pass |
| AC-2 | unit + e2e "AC-2: a category with services showing cannot be deleted until they are moved or hidden" (seeded Threading has 2 services) | pass |
| rules | "category documents must be a name of 1–40 characters and a whole-number order" | pass |

Unit and rules tests failed before the implementation. **Mutations** (each failed a test): deleting
despite services; swapping with the wrong neighbour; new category not appended; rules without validation;
fractional order allowed.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype | no category screen in the prototype; UI kit cards, buttons, dialog. `screenshots/` phone light/dark + `android-light-4-tablet.png`, `-5-laptop.png` (C-013) |
| ui: states | skeleton; empty "No categories yet" (unit); load error + Try again (unit); field errors; can't-delete message; confirm dialog |
| ui: a11y | axe on the page (unit); every button named ("Move Waxing up", "Delete Bridal") |
| data | rules tests; batch for reorder |
| process: checks | `npm run check` 99 tests; `npm run test:rules` 42 tests; e2e categories + evidence 8/8 |

## Deviations
- AC-1 "customers see the new order" proved at the data level (customer menu is BKG-001).
- AC-2 read literally: services that are **hidden** do not block deleting (the story says "move or hide").
  Hidden services would then point to a deleted category; SET-004 / BKG-001 must handle that — **C-019**.
- ACC-006 rules test now creates a valid category (`order` added) because categories are validated.
- Layout polish: at phone width "Delete" wraps under the other controls; tablet/laptop show one centred
  column — the owner's wide-screen layout is the open question C-013.
