# Implementation review: BKG-005 Prevent double bookings
**Status**: In progress
**Branch**: story/BKG-005-prevent-double-booking  ·  **Issue**: #32  ·  **PR**: —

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
