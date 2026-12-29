# System Design: Parlour Booking Platform

**Created**: 2026-11-26 · **Status**: Draft · **Vision**: [vision.md](vision.md)

## Modules

| Tier | Module | Purpose |
|:--:|---|---|
| S0 | [Foundation](foundation/foundation.brd.md) | Scaffold, CI, design tokens, UI kit, app shell, Firebase + emulators, rules harness, Worker |
| S1 | [Accounts & Access](accounts-access/accounts-access.brd.md) | Owner sign-in, customer identity (guest + Google), database security rules |
| S2 | [Parlour Setup](parlour-setup/parlour-setup.brd.md) | Services, packages, opening hours, blocks, booking rules |
| S3 | [Booking](booking/booking.brd.md) | Availability, request, hold, pending list, confirm/decline/suggest, done/no-show, expiry, cancel/reschedule |
| S4 | [Notifications](notifications/notifications.brd.md) | In-app bell, push, reminders, WhatsApp fallback |
| S4 | [Customer Experience](customer-experience/customer-experience.brd.md) | Home, menu, offers, showcase, reviews, my bookings, installable app |
| S5 | [Admin Dashboard](admin-dashboard/admin-dashboard.brd.md) | Today view, calendar, customers, earnings, wider owner layout on tablet and laptop (C-013) |
| S6 | [Languages](languages/languages.brd.md) | English and Telugu: language switch, every screen and every message (C-078) |

All 69 stories, their keys, dependencies and branch names: [STORY-INDEX.md](STORY-INDEX.md).

## Build Order

Tiers are built in order S0 → S6. Within a tier, a story is READY when every story in its
Dependencies table is merged and its prerequisite modules are fully merged
(`make check-deps`). The two S4 modules can be built in parallel. Dependencies are validated by
`make lint-plan`: no cycles, and no story may depend on a later tier.

## Booking lifecycle

```
            ┌───────── decline ─────────► Declined
Requested ──┼───────── confirm ─────────► Confirmed ──► Done
   │        └─ suggest new time ─► Suggested ─accept─► Confirmed      └──► No-show
   │                                   └─decline/expire─► Declined
   ├── customer cancels ─► Cancelled          Confirmed ── cancel (outside cutoff) ─► Cancelled
   └── no answer in time ─► Expired           Confirmed ── reschedule ─► Reschedule requested
```

A slot is held while a booking is Requested, Suggested, Confirmed or Reschedule requested.

## Notification rules

| Event | Customer | Owner |
|---|---|---|
| Requested | in-app | in-app + push |
| Confirmed / Declined / Suggested / Expired | in-app + push | — |
| Customer cancels or asks to reschedule | in-app | in-app + push |
| Day before / 2 h before | push reminder | — |
| 08:00 daily | — | push summary |

WhatsApp is a manual fallback button on every booking, never the only channel.

## Constraints

- **₹0 running cost.** Free tiers only, no credit card on any account (see [technology.md](technology.md)).
- **Times in Asia/Kolkata**, judged on server time.
- **Prices are stored on the booking** at request time; history never changes when prices do.

## Revisions
- 2026-12-28: Languages is English and Telugu only; the person dropped Hindi (C-078).
- 2026-12-27: Added Languages (S6, LNG-001…LNG-004) after the person chose English, Telugu and Hindi (C-078); it starts once every screen story is merged.
- 2026-11-26: Added Foundation (S0) and renumbered tiers; story-level dependencies; moved *Mark done or no-show* into Booking; added *See pending requests* and *Approve reviews*.
- 2026-11-26: Created. Capacity per slot is configurable, default 1, pending the owner's answer (C-001).
