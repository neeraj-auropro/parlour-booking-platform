# Implementation review: BKG-005 Prevent double bookings
**Status**: Done
**Branch**: story/BKG-005-prevent-double-booking  ·  **Issue**: #32  ·  **PR**: #103

## Plan

### Approach
- **One transaction (V-2)**: `requestBooking(db, id, booking, stillFree)` in `src/booking/requestBooking.ts` reads
  `slots/{date}` inside a Firestore transaction, asks `stillFree(holds)` (the same `daySlots` check the screen
  uses: hours, notice, blocks, holds against capacity) and only then writes the booking and its hold (C-040).
  Firestore retries a transaction whose read changed before commit, so of two requests for 16:00 at the same
  moment the second re-reads, sees the first hold and stops with `SlotTaken` (AC-1). No rules change: the rules
  already require the booking and its hold together (BKG-004).
- **Told and shown alternatives (AC-1)**: on `SlotTaken` the review screen says "4:00 PM on Wed 16 Dec was just
  taken" and shows the nearest free times (same day nearest first, else the next days), each one tap to choose;
  the screen then re-checks and she requests again. The same view appears when the live holds show her time taken.
- **Lost replies** keep working: a retry whose own hold is already there finds her booking (BKG-003 fix) first.

### Files
- `src/booking/requestBooking.ts` (new, no `import.meta`, so the emulator test runs the real code),
  `holds.ts` (shared reading of `holds`), `firebaseBookingStore.ts`, `bookingStore.ts` (`request(id, b, stillFree)`),
  `ConfirmPage.tsx` (taken view with nearest times), `availability.ts` (`nearestFree`).

### Tests
| ID | Test | Level |
|---|---|---|
| AC-1 | `AC-1: two customers requesting 16:00 at the same moment: exactly one succeeds, the other is told it was just taken and shown the nearest free times` | emulator + screen + e2e |
| V-1 | `V-1: simultaneous requests fired at the emulator produce exactly one booking` | emulator (two signed-in apps, Promise.all) |
| V-2 | `V-2: the slot check and the booking write happen in one transaction` | emulator (a hold appearing between check and write is caught) + screen |

### States
Taken view (message + nearest times, or "No free times nearby — pick another day" link); rest as BKG-003.

### Out of scope
Releasing holds (BKG-008/011/012); capacity setting (BKG-014); owner-side conflict checks (BKG-007).

### Approval
Approved under the standing approval of 2026-12-04 (D-007) and the 2026-12-11 instruction. Plan written 2026-12-12.

## Built
- `src/booking/requestBooking.ts`: `requestBooking(db, id, booking, stillFree)` — one Firestore transaction reads
  `slots/{date}`, asks `stillFree` (the review screen's own `daySlots` check) and only then writes the booking
  and its hold; otherwise `SlotTaken(held)`. Losing the race can also come back as a refused commit (the emulator
  checks the rules before the transaction's precondition): the day is then re-read, and if her time is taken it
  is reported as `SlotTaken`, anything else as the real error.
- `ConfirmPage.tsx`: "4:00 PM on Wed 16 Dec was just taken." with the four nearest free times that day as
  buttons (or "No other free times that day"), plus Pick another time; a tap chooses that time and she requests
  again. The same view (worded "is no longer available") appears when the live holds show her time gone.
- `availability.ts` `nearestFree`; `holds.ts` `readHolds` shared by the slot reader and the transaction.

## Proved
| ID | Test | Result |
|---|---|---|
| AC-1 | emulator `tests/rules/double-booking.test.ts`, screen `src/booking/confirm.test.tsx`, e2e `e2e/double-booking.spec.ts` — "AC-1: two customers requesting 16:00 at the same moment: exactly one succeeds, the other is told it was just taken and shown the nearest free times" (two signed-in apps; the refusal carries the holds; on screen the message, 11:30/12:00/12:30/1:00 offered, one tap and a new request; e2e two browsers tapping together: one waiting page, one "just taken" with nearest times, one booking in Firestore) | pass |
| V-1 | emulator "V-1: simultaneous requests fired at the emulator produce exactly one booking" (Promise.all of the real request code from two guest sessions) | pass |
| V-2 | emulator "V-2: the slot check and the booking write happen in one transaction" (a screen that still thinks 18:00 is free is refused on what the transaction reads; nothing written); screen test that the request is handed the screen's own check | pass |

Tests failed before the implementation (module missing; check argument missing). **Mutations** (each failed a
test): no check in the transaction; no re-check after a refused commit; holds read outside the transaction; the
screen passing an always-free check; "just taken" not set; a nearest time not chosen on tap.

## Verified
| Item | Evidence |
|---|---|
| ui: prototype `#book-confirm` error state | `screenshots/` "just taken" with nearest times, Android and iPhone (the prototype's "That time was just taken. Pick another — nothing was booked." banner, with the nearest times the story asks for) |
| ui: states / a11y | just taken, no longer available, nearest times, none that day; axe on the taken view |
| data | no rules change (BKG-004 rules already require booking + hold together); slot check and write in one transaction |
| process: checks | `npm run check` 227 tests; build ok; `npm run test:rules` 79 tests; double-booking e2e passed twice per phone; related e2e 28/28 |

## Deviations
- The losing request's Firebase SDK prints a console warning for the refused commit; it is expected and handled.
- Rules still cannot refuse an overlapping hold written by someone bypassing the app (C-040): the transaction
  protects every request made through the app, and the owner confirms each one.

## Review fixes (PR #103 review: nothing must-fix)
- **Her own hold is never a clash**: the transaction and the re-check ignore the hold of the booking being
  requested, so a retry after a lost reply is refused as "already exists" (then found by BKG-003's recovery),
  never shown as "just taken" (emulator test; mutation failed it).
- **V-1 proves overlap**: three rounds fire two requests together; each round must end with exactly one booking,
  and at least one round must show the loser checking again after the winner's write (3+ checks).
- **V-2 evidence**: the check and both writes are in one `runTransaction` (`requestBooking.ts`); the concurrent V-1
  rounds fail if the holds are read outside it (mutation recorded above). The sequential V-2 test shows a screen
  that still thinks the time is free is decided by what the transaction reads.
- "Just taken" shows the server's holds as the transaction read them (not merged with older ones); focus moves to
  the new time after a nearest time is tapped; a misplaced comment moved back.
