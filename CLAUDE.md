# CLAUDE.md — read this first

## What this project is
A premium, installable web app for a women's beauty parlour run by the developer's mother.
Customers browse services, see real free slots and **request** bookings; the owner confirms,
declines or suggests another time, and runs her day from her phone. Built by her son with Claude.

## Hard constraints (agreed with the person)
- **₹0 running cost, no credit card on any account.** Firebase Spark (Auth, Firestore, Hosting, FCM)
  + Cloudflare Workers free plan for push sending and scheduled jobs. No Cloud Functions, no Firebase
  Storage (both need Blaze), no SMS/OTP, no WhatsApp Business API, no custom domain.
- **Web app (PWA), not Play Store.** Shared by link and QR code; installable to the home screen.
- **Premium feel and no risk**: strict process, tests first, evidence for every claim.
- The person is on **Windows** (PowerShell). Use `python tools/run.py <task>` where docs say `make`.

## How work is done — follow exactly
1. Read `docs/AI-RULES.md` (binding), `docs/WORKFLOW.md`, `CONTRIBUTING.md`.
2. One story = one GitHub issue `[KEY] Title` = one branch `story/<KEY>-<slug>` = one PR into `dev`.
3. Lifecycle commands: `/pick-story` → `/plan-story` (stop for approval) → `/implement-story`
   (tests first, seen failing) → `/verify-story` (evidence per §9 item) → `/raise-pr` → `/review-pr`.
4. Stories are generated from `tools/catalogue.py`. Never hand-edit generated files; change the
   plan on a `plan/` branch and run `python tools/run.py generate`.
5. When anything is unclear or two sources disagree: stop and ask. Never guess.

## Where things are
- Plan: `specs/vision.md`, `personas.md`, `system.md`, `architecture.md`, `technology.md`, `STORY-INDEX.md`
- Stories: `specs/{module}/{feature}/{story}/{story}.story.md` (68 stories, tiers S0–S6)
- Demo pages: `mocks/stories/<KEY>-<slug>.html`; board: `mocks/developer-board.html`
- Decisions and open questions: `knowledge/`; short reminders: `memory/MEMORY.md`

## Current state (2026-11-26)
- Planning complete; **no application code yet**. First READY story: **FND-001 Scaffold the application**.
- `mocks/personas-prototype.html` is a **placeholder**. Build the prototype before FND-003 (design
  tokens) and before any screen story. It becomes the source of truth for every screen.
- Repo: private `neeraj-auropro/parlour-booking-platform`. Default branch `main`, integration
  branch `dev`, settings copied from `auropro-hyd/predictive-maint-platform` (D-005). No branch
  protection on a free private repo (D-004). Story issues: `python tools/run.py issues`.

## Open questions for the person (needed for the prototype)
1. Capacity per slot — one customer at a time, or helpers? (C-001; default 1 until answered)
2. Parlour name and logo
3. Preferred colours/style
4. Services with price and duration; bridal/festival packages
5. Opening hours per day, break, weekly off
6. Booking window, minimum notice, request expiry, cancellation cutoff
7. WhatsApp number and area/address
8. ~~Languages~~ — answered 2026-12-27: English, Telugu and Hindi (C-078, stories I18N-001…004)
9. The owner's phone model (admin side is designed for it first)

Record each answer in `knowledge/clarification-index.md` when given.
