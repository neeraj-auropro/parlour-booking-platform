# Implementation review: NTF-007 WhatsApp message buttons
**Status**: Done
**Branch**: story/NTF-007-whatsapp-buttons  ·  **Issue**: #47  ·  **PR**: —

## Plan

### Approach
- **Where**: the owner's booking screen `/owner/booking/:id` (prototype `#owner-booking`). BKG-010 already shows a
  plain `wa.me/91…` link there. NTF-007 turns it into **Message on WhatsApp**, which opens WhatsApp to the
  customer's number with a ready message for the booking's status. The owner can still edit the message in
  WhatsApp before she sends it. These are free click-to-chat links only: no WhatsApp Business API (₹0 rule).
- **Message per status (C-052, market practice)**: the message gives the customer's name, the parlour's name,
  the day, time and services, and a link to her booking page (`<origin>/booking/<id>`):
  - requested: "we have your request … we'll confirm shortly"
  - suggested: "we can't do <time>; could you come <suggested day/time> instead? Please accept or pick another time"
  - confirmed: "your booking … is confirmed. See you then!"
  - declined: "sorry, we can't take your request …" plus her decline reason when there is one
  - cancelled: "your booking … is cancelled"
  - expired: "sorry we couldn't answer your request in time; please choose another time"
  - done: "thank you for visiting today"
  - no-show: "we missed you … would you like to book another time?"
  - anything else: "about your booking on …"
- **Number**: the same rule as CX-009's `messageLink`: digits only; a number without `+` loses leading zeros; 10
  digits get `91`; fewer than 11 digits means no button. This lives in a shared `src/booking/whatsapp.ts`
  (`whatsappLink(phone, text)`). CX-009 (#117, not merged yet) should call it rather than repeat the rule; whichever
  PR merges second makes that one-line switch.
- **Encoding (V-1)**: the text is passed through `encodeURIComponent` as `?text=`, so `&`, `#`, `?`, `+`, `%`,
  emoji and Telugu in names or services stay inside the message and never break the link.
- **Parlour name**: read live from `settings/parlour.name` (public; the placeholder "Parlour" until the person gives
  the real name, C-008). If it can't be read, the message says "the parlour" (the button still works).
- **Button (C-053)**: the AC names it "Message on WhatsApp", so that is the visible label, with her number on a
  second line ("98765 43210"). The prototype says "WhatsApp <number>"; the AC's wording wins and the number stays
  visible. No `aria-label` override, so the accessible name contains the visible text (WCAG 2.5.3). It opens in a
  new tab (`target="_blank" rel="noreferrer"`), as CX-009 does; on phones the WhatsApp app takes it.

### Files
| File | Change |
|---|---|
| `web-ui/src/booking/whatsapp.ts` (new) | `whatsappNumber(phone)` and `whatsappLink(phone, text)`: the shared wa.me rule |
| `web-ui/src/booking/whatsapp.test.ts` (new) | number rule and encoding (V-1) |
| `web-ui/src/notifications/ownerMessage.ts` (new) | `ownerMessage(booking, customer, parlourName, bookingUrl)`: the text for each status |
| `web-ui/src/notifications/ownerMessage.test.ts` (new) | AC-1 per status, V-1 symbols |
| `web-ui/src/owner/booking/ownerBookingStore.ts` | adds `suggested` (date, start), `declineReason`, `parlourName` |
| `web-ui/src/owner/booking/firebaseOwnerBookingStore.ts` | reads those fields; watches `settings/parlour` for the name |
| `web-ui/src/owner/booking/OwnerBooking.tsx` | the Message on WhatsApp button with the ready message |
| `web-ui/src/owner/booking/booking.test.tsx` | the BKG-010 link assertion follows the new label; NTF-007 screen tests |
| `web-ui/e2e/whatsapp-buttons.spec.ts` (new) | AC-1 and V-1 end to end on the emulators (phone sizes) |
| `knowledge/clarification-index.md` | C-052, C-053 |

### Data & rules
Reads only: `bookings/{id}` (`suggestedDate`, `suggestedStart`, `declineReason`, as well as what BKG-010
already reads), `customers/{uid}` (name, phone), `settings/parlour` (name, already public). No writes and no rule
changes.

### Tests
| ID | File | Title | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `ownerMessage.test.ts` | `AC-1: the ready message matches each booking status` | the text for every status, with name, parlour, day, time, services, link; suggested time; decline reason | unit |
| AC-1 | `booking.test.tsx` | `AC-1: Message on WhatsApp opens WhatsApp to her number with a message for the booking's status` | link `https://wa.me/919876543210?text=…` decodes to the confirmed message; follows a live status change to Declined | component |
| AC-1 | `whatsapp-buttons.spec.ts` | `AC-1: Message on WhatsApp opens WhatsApp to her number with a message for the booking's status` | a seeded suggested booking: the link's number and decoded text, at Android and iPhone sizes | e2e |
| V-1 | `whatsapp.test.ts` | `V-1: names with symbols are encoded and never break the link` | `&#?+%=/` emoji and Telugu round-trip through `URL.searchParams`; nothing leaks into the path or another query parameter | unit |
| V-1 | `booking.test.tsx` | `V-1: a name with symbols stays inside the WhatsApp message` | name "Sneha & Co #1 ?x=y+50%" and a service "Facial + Wax": exact decoded text, only `text` as a parameter | component |
| V-1 | `whatsapp-buttons.spec.ts` | `V-1: a name with symbols stays inside the WhatsApp message` | the same through Firestore and the real page | e2e |
Also (no ID): number rule (10 digits → 91; +91 kept; 0-prefix dropped; too short → no button).

### States
- Loading / error / not found: unchanged from BKG-010 (skeleton, retry, "Booking not found").
- No usable phone: no button (as before).
- Parlour name not loaded yet or unreadable: "the parlour" in the text; the button never waits on it.
- Success: the button is a plain link; WhatsApp opens. The status chip and message follow live status changes.

### Risks
- An unencoded `&`/`#` cuts the message short: V-1 tests decode the link and compare the whole text.
- Wrong status text: one assertion per status.
- A wrong country code (90 = Turkey): number-rule tests.
- Diverging from CX-009's rule: one shared helper; noted for whichever PR merges second.

### Out of scope
The customer's own "Message" on her status page (CX-009), messages from the Requests list (no AC asks for it),
sending anything automatically (would need the paid Business API), the real WhatsApp number and parlour name
(C-008, from the person).

### Approval
Approved under standing approval D-007 (2026-12-04) and the 2026-12-11 instruction. Plan written 2026-12-19.

## Built
- `web-ui/src/booking/whatsapp.ts`: `whatsappNumber(phone)` (digits only; no `+` → leading zeros dropped; 10 digits →
  `91…`; fewer than 11 → none) and `whatsappLink(phone, text)` → `https://wa.me/<number>?text=<encodeURIComponent>`.
- `web-ui/src/notifications/ownerMessage.ts`: `ownerMessage(booking, name, parlour, bookingUrl)`, the text for each
  status (C-052), ending with a link to her booking page.
- `web-ui/src/owner/booking/OwnerBooking.tsx`: **Message on WhatsApp** with her number on a second line (C-053),
  `target="_blank" rel="noreferrer"`; follows the live status; no button without a usable number.
- `ownerBookingStore.ts` / `firebaseOwnerBookingStore.ts`: the booking now carries `suggested` and `declineReason`;
  `watchParlourName` reads `settings/parlour.name` live ('' when unset or unreadable).
- `knowledge/clarification-index.md`: C-052 (message per status), C-053 (button label).

## Proved

### Tests seen failing first (before the implementation, 2026-12-19)
```
 FAIL  src/booking/whatsapp.test.ts — Failed to resolve import "./whatsapp"
 FAIL  src/notifications/ownerMessage.test.ts — Failed to resolve import "./ownerMessage"
 × AC-1: marking a past confirmed booking Done … (link "Message on WhatsApp" not found)
 × AC-1: Message on WhatsApp opens WhatsApp to her number with a message for the booking's status
 × AC-1: a suggested time is in the message
 × V-1: a name with symbols stays inside the WhatsApp message
      Tests  4 failed | 8 passed (12)
```
After the implementation: `Tests  18 passed (18)`.

### Mutations (each restored afterwards; every one failed at least one test)
| Mutation | Failed tests |
|---|---|
| `encodeURIComponent` → `encodeURI` (`&`, `#`, `?`, `+` unescaped) | both V-1 |
| text not encoded at all | V-1 ×2, AC-1 ×2 |
| no `91` for a 10-digit number | number rule, V-1, AC-1 ×3 |
| confirmed says "We have your booking…" | AC-1 ×2, V-1 ×2, no-parlour-name |
| decline reason dropped | AC-1 (unit), AC-1 (screen, live change to Declined) |
| suggested time replaced by the original time | AC-1 (unit), AC-1 suggested (screen) |
| screen always sends the confirmed message | AC-1 (screen) ×2 |

### End to end (emulators, Android 360 px + iPhone)
- Seen failing first: with `OwnerBooking.tsx` from `origin/dev`, `e2e/whatsapp-buttons.spec.ts` → `4 failed`
  (link "Message on WhatsApp 98765 43210" not found).
- After: AC-1 (suggested → message with the suggested time; live change to Confirmed → confirmed message) and V-1
  (name `Sneha & Co #1 ?x=y+50%`, service `Facial + Wax & Thread`, phone `+91 98765-43210`) pass on both projects;
  keyboard check (Tab reaches the link, `:focus-visible` ring) passes on Android; light and dark, reduced motion,
  no console errors or warnings on both. Playwright's WebKit leaves links out of Tab (Safari's default), so the
  keyboard part runs on the Chromium project only.

### Full local suite (2026-12-19, after merging origin/dev with CX-009 #117 and CX-005 #119)
- `npm run check`: 42 files, **366 passed**; `npm run build`: ok; `generate` + `git diff --exit-code`: clean;
  `lint-plan`: passed (64 stories); `test-tools`: 32 OK.
- `npm run test:rules`: **114 passed** (an earlier run had one failure in NTF-001's `notification-bell` V-1,
  code this story doesn't touch; it passed on the re-run: flaky, to report).
- `npm run test:e2e`: 134 passed, 80 skipped (evidence), 6 failed, all iPhone/WebKit. Re-running only those:
  5 passed; `owner-sign-in` AC-1 [iphone] still fails with the Windows-WebKit-only "rewinding of the data
  stream" error already recorded by NTF-001 as there before (passes on Linux CI).

### Also changed
- CX-009's `messageLink` (`src/booking/calendar.ts`) now calls the shared `whatsappLink`, so the number rule
  lives in one place; CX-009's tests pass unchanged.

## Verified
| §9 item | Verdict | Evidence |
|---|---|---|
| **AC-1** proved by a named test | ✅ | `ownerMessage.test.ts` "AC-1: the ready message matches each booking status" (every status, suggested time, decline reason); `booking.test.tsx` "AC-1: Message on WhatsApp opens WhatsApp to her number…" (number `919876543210`, exact decoded text, follows a live change to Declined) and "AC-1: a suggested time is in the message"; `e2e/whatsapp-buttons.spec.ts` AC-1 (suggested → confirmed live, Android + iPhone). Failed before; mutations (wrong status text, reason dropped, suggested time lost, screen ignoring status) each caught. |
| **V-1** symbols encoded | ✅ | `whatsapp.test.ts` V-1 (`&#?+%=/`, newline, Devanagari, Telugu, emoji round-trip; only `text` param; no `+` for spaces); `ownerMessage.test.ts` V-1; `booking.test.tsx` V-1; e2e V-1 through Firestore. `encodeURI` and no encoding mutants both caught. |
| Matches the prototype screen | ✅ | `#owner-booking`: same card, button inside it below Total, outlined secondary style; label per AC (C-053), number kept on a second line. Screenshots in `screenshots/` (Android + iPhone, light + dark). |
| Loading, empty, error, success states | ✅ | Loading/error/not found unchanged from BKG-010 (existing tests pass); no usable number → no button ("no usable phone number means no WhatsApp button"); parlour name unreadable → "the parlour" ("without the parlour name it still reads well"); success = link. |
| 360 px Android and iPhone | ✅ | Playwright `android` (360×780) and `iphone` projects: all NTF-007 e2e pass on both. |
| No console errors/warnings; no layout shift | ✅ | e2e "…no console errors (light/dark)" asserts none on both projects (except Windows-WebKit's own transport message, see Full local suite); the button renders with the booking (no late insert), the parlour name only changes the link text. |
| Keyboard; accessible names; focus visible | ✅ | e2e: Tab reaches the link and `:focus-visible` outline shows (Chromium; WebKit leaves links out of Tab like Safari); accessible name = visible text "Message on WhatsApp 98765 43210"; axe clean in `booking.test.tsx`. |
| Reduced motion; contrast AA light and dark | ✅ | No animation added; e2e runs with `reducedMotion: 'reduce'`; existing tokens only (`text-muted` on `surface`, `ink` on `surface`, already checked AA by FND-003 and axe in the screen test). |
| Issue was READY | ✅ | `python tools/run.py check-deps --story NTF-007` → `🟢 S4 READY NTF-007 whatsapp-buttons` (2026-12-19). |
| Branch named and cut from latest dev | ✅ | `story/NTF-007-whatsapp-buttons` from `origin/dev` 770296c; dev merged in since (#117, #119). |
| Plan written and approved before coding | ✅ | `## Plan` above, approved under D-007, before the first test. |
| Every AC/V has a test, each failed first | ✅ | `## Proved`: unit/screen 4 failed then 18 passed; e2e 4 failed with `origin/dev` screen. |
| `npm run check`, build, rules pass | ✅ | `## Proved` → Full local suite (and the re-run before the PR). |
| No changes outside scope | ✅ | `git diff origin/dev --stat`: every file is in the plan's Files table, plus `calendar.ts` (CX-009's link now calls the shared helper, planned under Approach → Number) and screenshots. No `.only`, `.skip`, `@ts-ignore`, `eslint-disable` or `any` added. |
| Review complete, Status: Done | ✅ | This file. |
| PR template, Closes #47, CI green | ⏳ | At PR time. |
| Reviewed with `/review-pr` | ⏳ | At PR time (independent review subagent). |

## Deviations
- C-053: the button label follows the AC ("Message on WhatsApp") rather than the prototype ("WhatsApp <number>").
- Keyboard reach is proved on Chromium only (Playwright WebKit doesn't Tab to links).

## Review fixes (independent review, 2026-12-21: nothing must-fix)
| Finding | Action |
|---|---|
| SHOULD: a suggestion that expires (BKG-011 expires `suggested` too) got "we couldn't answer in time" | Fixed: own message naming the suggested time; unit test `AC-1: a suggestion she never answered expires with its own message` (seen failing first) and e2e `AC-1: the decline reason and an expired suggestion are read from the booking`. C-052 updated. |
| NIT: decline reason ending in `?` or `)` got an extra `.` | Fixed: a full stop is added only when the reason has no ending of its own; unit test (seen failing first). |
| NIT: `declineReason` not read through Firestore in any test | Fixed: the e2e above seeds it in Firestore. |
| NIT: confirmed booking with a pending move doesn't mention the move | Kept: the screen tells the owner to answer the move in Requests first; the message is still true. |
| NIT: no new-tab cue on `target=_blank` | Kept: advisory, not AA; the label already says WhatsApp opens. Same as CX-009. |
| NIT: BKG-010 href assertion is loose | Kept: the NTF-007 tests check the full decoded text, parameters and hash. |
| NIT: status chip shows raw `suggested` / `expired` (BKG-010 code) | Out of scope: follow-up for the owner booking chip labels. |

## Final local suite (2026-12-26, merged with origin/dev 54fc894; emulator lock held for the whole run)
- `npm run check`: **381 passed**; build ok; `generate` clean; `lint-plan` passed; `test-tools` 32 OK; `test:rules` **118 passed**.
- `test:e2e`: **147 passed**, 84 skipped (evidence), 4 failed, all iPhone/WebKit, none in this story's spec.
  Re-run alone under the lock:
  - `guest-details` and `pending-requests`: pass, so load flakes.
  - `owner-sign-in` AC-1: the known Windows-WebKit transport error (NTF-001 note; passes on Linux CI).
  - `double-booking` AC-1: failed once more in the 4-spec batch (customer status page stuck on "Loading your booking"
    while the Firestore emulator connection was "unavailable"). Investigated: alone, `--repeat-each 3` on iPhone passes
    **3/3 on origin/dev and 3/3 on this branch**, so it is a load flake that exists without this change.
- Rules on 2026-12-21: NTF-001 `notification-bell` V-1 failed once in the full run and passed alone (9/9). Likely cause:
  the "phone's clock" cases use `new Date()`, which can equal `request.time` at millisecond precision on a fast
  local emulator. Follow-up for NTF-001: use a clearly different time.

## Final local suite after merging CX-010 #120 (2026-12-26, origin/dev 1bb28e7; lock held throughout)
- `npm run check`: **395 passed**; build ok; `generate` clean; `lint-plan` passed; `test-tools` 32 OK; `test:rules` **119 passed**.
- `test:e2e`: **147 passed**, 84 skipped, 6 failed, none in this story's spec. Re-run alone under the lock:
  - `double-booking`, `hold-slot` and `request-booking` (×2) on iPhone: all pass, so load flakes.
  - `owner-sign-in` [iphone]: the known Windows-WebKit transport error.
  - `home-speed` [android] (CX-001, 2000 ms budget): 2314 ms in the full run, and over budget again alone. Investigated:
    `--repeat-each 3` on the same machine gave origin/dev **1693 / 2073 / 1808 ms (1 over)** and this branch
    **1764 / 1848 / 1732 ms (all pass)**. The home page imports nothing this story changed. It is close to the budget
    under load on this shared machine, not a regression. The threshold was not changed.
- Follow-up seen (CX-001, outside this story): `src/home/homeData.ts` `whatsappHref` / `telHref` repeat the number
  rule without the 91 prefix: a number saved as "90000 00000" would open wa.me/9000000000 (+90, Turkey). It should
  use `whatsappNumber` from `src/booking/whatsapp.ts`.

## Final local suite after merging NTF-003 #121 (2026-12-26, origin/dev c65f1ff; lock held throughout)
- `npm run check`: **408 passed**; build ok; `generate` clean; `lint-plan` passed; `test-tools` 32 OK; `test:rules` **119 passed**.
- `test:e2e`: **153 passed**, 87 skipped, 3 failed (iPhone, other specs). Re-run alone under the lock: `hold-slot` and
  `request-rules` 4/4 pass (load flakes); `owner-sign-in` [iphone] is the known Windows-WebKit transport error.
