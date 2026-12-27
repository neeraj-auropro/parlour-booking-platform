# Implementation review: CX-004 Offers with countdown
**Status**: Done
**Branch**: story/CX-004-offers-countdown  ·  **Issue**: #51  ·  **PR**: —

## Plan

Approved under the standing approval D-007 (the person, 2026-12-04: run stories back-to-back; stop only for
money, accounts, contradictions or scope changes). Assigned to this session by the coordinating session on
2026-12-27. Open points decided by common salon-app practice and recorded as C-074 and C-075.

### Approach
- **An offer is a short title and an end time**: `offers/{id}` = `{ title, endsAt }`. The prototype's home card shows
  exactly this ("Festive offer: 15% off facials", "Ends in 2 days 4 hrs", **See**). An offer is a notice, not a price
  rule: prices still come only from the menu. To change a price for an offer, she edits the service or makes a
  package. This keeps BKG-003's price rules untouched (C-074).
- **Customers (AC-1)**: Home shows every offer that hasn't ended, soonest-ending first, as the prototype's card:
  - warning-soft background, the title in bold, "Ends in …", and **See** to the menu.
  - The countdown re-reads every 30 seconds, when she returns to the tab, and at the exact moment the offer ends.
    At that moment the card disappears on its own, without a reload.
  - Home reads offers the way it reads blocks (CX-003): one REST query, `endsAt > now`, ordered by `endsAt`.
    `index.html` starts the same query early in production (CX-001 AC-1 speed), using `offersQuery` kept in step.
  - If offers can't be read, the card is simply hidden; the rest of Home still shows.
- **Owner (V-1)**: Settings → **Offers** (`/owner/settings/offers`), a new screen in the same style as Packages:
  - **Running now**: each offer with "Ends in …", **Edit** (title and last day) and **End now**.
  - **Ended**: the 5 most recent, for reference.
  - **Add an offer**: title, up to 60 characters, plus **Last day**, a date. The offer runs until the end of that
    day in parlour time (midnight Asia/Kolkata). The last day must be today or later, and at most a year ahead.
  - **End now** asks for confirmation, then sets `endsAt` to the server's time. It disappears from Home at once.
- **Clock**: every write is checked against the server's clock (`request.time`). The phone's clock is used only to
  draw the countdown, as with the open-now badge (C-064).

### Files
| File | Change |
|---|---|
| `firestore.rules` | `validOffer` (`title` 1–60 characters, `endsAt` timestamp, no other fields). Create/update: owner only, and `endsAt > request.time`. An update may also set `endsAt == request.time` (End now). Delete: owner only. |
| `web-ui/src/home/offers.ts` (new) | Pure helpers: `endsInLabel(ms)`, `activeOffers(list, now)`, `lastDayEnd(date)`, `checkOffer(form, today)`, `offersQuery(nowIso)`, the `Offer` type. |
| `web-ui/src/home/homeStore.ts` | `ParlourHome.offers: Offer[] \| null`. |
| `web-ui/src/home/homeData.ts` | Reads offers next to settings and blocks; takes the early read; a failed read gives `null`. |
| `web-ui/index.html` | Starts the offers query early, as for blocks. |
| `web-ui/src/home/HomePage.tsx` | `OfferCards` under the open-now badge: the countdown, auto-hide at the end, and **See** to the menu. |
| `web-ui/src/owner/offers/offerStore.ts`, `firebaseOfferStore.ts` (new) | `watch`, `add`, `update`, `end` (End now writes `serverTimestamp()`). |
| `web-ui/src/owner/offers/OwnerOffers.tsx` (new) | The owner screen: Running now, Ended, the add/edit form, End now. |
| `web-ui/src/owner/pages.tsx`, `src/app/routes.tsx` | The Settings row "Offers" and the route `settings/offers`. |
| `web-ui/scripts/sample-data.mjs` | Removes the sample offer's unused `visible` field, so the seed matches the new rules shape. |
| `web-ui/tests/rules/parlour-data.test.ts` | The owner's offer write uses a valid offer. |
| `knowledge/clarification-index.md` | C-074 (offer model, owner screen), C-075 (countdown wording and timing). |

### Data & rules
- **Reads**: `offers` (public, `endsAt > now`) on Home; all offers, owner side.
- **Writes**: owner only, `{ title, endsAt }`.
- **No transactions needed**: each write sets one document, and nothing depends on other data.
- **No personal data**: an offer holds only a title and an end time.

### Tests
| ID | File | Title starts with | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/home/offers.test.ts` | `AC-1:` | The label for days, hours, minutes and under a minute; only offers not yet ended, soonest first; the last day ends at midnight IST. | unit |
| AC-1 | `src/home/home.test.tsx` | `AC-1:` | An active offer shows with "Ends in …" and **See**. It disappears on its own when its end passes (fake timers). A failed offers read hides only the offers. | component |
| AC-1 | `tests/rules/offers.test.ts` | `AC-1:` | Everyone (signed out, guest, customer, another customer, owner) can read offers. | rules |
| AC-1 | `e2e/offers.spec.ts` | `AC-1:` | An offer ending in 2 days shows on Home with its countdown. One ending in a few seconds disappears without a reload. Screenshots in light and dark. | e2e |
| V-1 | `src/owner/offers/offers.test.tsx` | `V-1:` | Create, edit and End now call the store correctly; every invalid field is named; loading, empty and error states work. | component |
| V-1 | `tests/rules/offers.test.ts` | `V-1:` | The owner can create, edit and end an offer. Non-owners can't write. A past end, an end equal to the server time on create, extra fields, or a bad title are refused. | rules |
| V-1 | `e2e/offers.spec.ts` | `V-1:` | The owner adds an offer, edits it and ends it in the UI; Home shows, updates and then drops it. | e2e |

### States
- **Home**: offers load with the rest of the page, so the existing skeletons cover loading. With no offers, no card
  shows (as in common salon apps). On a failed read the offers card is hidden. On success, the cards show.
- **Owner screen**:
  - loading: a skeleton;
  - error: "Couldn't load offers." with Try again;
  - empty: "No offers yet", with Add an offer;
  - a failed save names what went wrong and keeps the form.

### Risks
- **The countdown drifts or never hides**: the unit tests cover the label maths; the component and e2e tests watch
  a card disappear exactly at its end.
- **A phone with a wrong clock**: the server's clock decides every write. A wrong phone clock only shifts the
  countdown it draws.
- **Home becomes slower**: the offers query starts early, alongside the others; `home-speed` (CX-001 AC-1) stays in
  the suite.
- **`index.html` and `homeData` drift apart**: both build the same query, with a comment in each, like `blocksQuery`.

### Out of scope
- Discounts applied to prices automatically: not asked for. Offers are notices (C-074).
- Offer pictures: there is no Storage on Spark (D-002).
- Push or WhatsApp messages about offers: the NTF stories don't include offers.
- Deleting offers from the screen: an ended offer stays listed under Ended; the rules still allow the owner to
  delete.

## Build notes

- **Seen failing first** (2026-12-27 09:53, on the unchanged code): the offers rules V-1 tests failed (reads were
  already open, so AC-1 passed); all 6 offers e2e tests failed on both phones; the unit and component tests failed
  at import. Review fixes: the new `json()`-drops test failed before `queryRows` caught it; the "End now on an
  ended offer" rules test is proved by the rule mutation below.
- **First full run (11:42)** failed at rules: the V-1 rules test ended `offers/new` after `h.expect`, which resets
  the data to the seed, so the update hit a missing document. Fixed in the test (the owner adds it again first);
  no assertion was weakened.
- **Second full run (15:34)**: all non-e2e steps passed. e2e found `getByLabel('Offer')` also matching the seeded
  offer's buttons (now the exact textbox), and `home-speed` expecting one `runQuery` (Home now sends two; each
  is named by its collection and must still be sent once).

### Mutations
| Mutation | Caught by |
|---|---|
| `activeOffers` keeps an offer at its exact end (`>=`) | offers.test, home.test (3 failed) |
| `lastDayEnd` ends at the start of the last day | offers.test, owner offers (3 failed) |
| a past last day accepted | offers.test, owner offers (2 failed) |
| 61-character title accepted | offers.test, owner offers (2 failed) |
| Ended list not capped at 5 | owner offers (1 failed) |
| Home shows offers without the clock filter | home.test (3 failed) |
| rules: create without `endsAt > request.time` | offers rules |
| rules: End now may change other fields | offers rules (new assertion) |
| rules: title up to 61 | offers rules |
| rules: extra fields allowed | offers rules |
| rules: no `endsAt is timestamp` | **survived**: equivalent; a non-timestamp end is still refused because comparing it with `request.time` fails. Kept as a guard. |

## Independent review (reviewer agent, 2026-12-27)

Nothing must-fix. Resolved:
- **SHOULD** a body that drops after a 200 rejected the whole Home load: `queryRows` now catches it, so only the
  offers (or blocks) are hidden; new test.
- **SHOULD** the e2e brief offer (12 s) could end before a slow reload: now 45 s, still "less than a minute".
- **SHOULD** End now on an already-ended offer moved its end date: the rule now requires the offer to be running;
  new rules test.
- **NIT** reviving an ended offer by giving it a later end: recorded as decided in C-074.
- **NIT** focus after a refused save: already returns to the Offer field (it has `autoFocus`); a test now guards it.

Kept, with reasons:
- **NIT** right after End now, a phone clock behind the server could list the offer under Running now for those
  seconds. The phone clock is display-only by C-064, and phones keep network time; not worth local state.
- **NIT** the seeded sample offer ends at seed time + 7 days, not midnight: seed data only, harmless.
