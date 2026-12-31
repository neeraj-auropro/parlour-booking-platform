# Implementation review: LNG-002 Customer screens in Telugu
**Status**: In progress
**Branch**: story/LNG-002-translate-customer-screens  ·  **Issue**: #137  ·  **PR**: —

## Plan

**Approved by the parent session for the owner, 1 Jan 2027.** Cut from dev `3b0b4eb` (LNG-001 #172 merged);
`check-deps --story LNG-002` → READY. Basis: `lng-prep/LNG-002-strings.md` (re-scanned 30 Dec against 1bd5b38;
re-checked here against 3b0b4eb, where LNG-001 already moved the home page, header, tab bar and profile language row)
and `lng-prep/CONVENTIONS.md`, adapted to LNG-001's catalogue and key pattern as merged.

### Approach

LNG-001's own framework, unchanged: `useI18n()` gives `t` and `fmt` in screens; helpers outside React take
`lang: Language = 'en'` and call `translate(lang, key, params)` (the `statusLabel` / `endsInLabel` pattern), so the
owner screens that share a helper stay English until LNG-003. Every customer text moves into
`messages/customer.{en,te}.ts`; words used on both sides (loading, try again, close, error panel, not found, the bell
and notification list) go into `messages/shared.{en,te}.ts` under `common.` / `error.` / `nav.`. English output stays
byte-for-byte the same, so the existing English tests are the regression net. Plurals use `_one`/`_other` with
`{count}` (Intl.PluralRules); sentences are whole keys with `{placeholders}`; owner- and customer-typed text is passed
in as a placeholder and never translated (C-083). Dates, times and money go through `fmt`.

The work is split into four groups with separate files and separate marked sections of the message files, done in
parallel: **A** app shell, install help, UI kit defaults, sign-in, profile; **B** menu, pick a time, your details,
Review & request; **C** status page, change time, my bookings, book again, leave a review; **D** gallery, bell and
notifications list, push offer.

### Files

| File | Change |
|---|---|
| `src/i18n/messages/customer.{en,te}.ts` | customer keys, one section per group |
| `src/i18n/messages/shared.{en,te}.ts` | `common.*`, `error.*`, `nav.gallery`, durations, notification words |
| `src/app/{ErrorPanel,ErrorScreen,AppErrorBoundary,NotFound}.tsx`, `src/install/*`, `src/ui/{Dialog,Feedback}.tsx`, `src/account/*` | group A: `t()` |
| `src/booking/{MenuPage,SlotsPage,BookDetails,ConfirmPage,ItemList}.tsx`, `selection.ts`, `packages.ts`, `availability.ts`, `blocks.ts`, `slots.ts`, `requestRules.ts`, `phone.ts` | group B: `t()`, helpers take `lang` |
| `src/booking/{BookingStatus,RescheduleDialog,MyBookings,RebookPage,LeaveReview}.tsx`, `statusSteps.ts`, `answerBy.ts`, `rebook.ts` | group C |
| `src/gallery/*`, `src/notifications/{Bell,CustomerBell,NotificationsList,NotificationsPage}.tsx`, `notices.ts` (`agoLabel`, `noticeWhen` only), `src/push/PushOffer.tsx` | group D |
| `src/test/telugu.tsx` | `renderInLanguage` and `englishLeft` (English words left in a rendered screen, text and accessible names) |
| `src/i18n/customer-text.test.ts` | V-1 source scan |
| `*-language.test.tsx` per group | AC-1, AC-2, AC-3, V-2 component tests |
| `e2e/customer-language.spec.ts` | AC-1/AC-3 Telugu booking flow on both phones; V-3 screenshots |

### Data and rules

None. No Firestore field, rule or index changes; the language choice and its sync are LNG-001's.

### Tests

| ID | File | Test | Level |
|---|---|---|---|
| AC-1 | `*-language.test.tsx` (A–D) | each customer screen and state rendered in Telugu shows the Telugu text, and `englishLeft` finds no English word in its text, `aria-label`, `placeholder`, `title` or `alt` (owner data excepted) | component |
| AC-1 | `e2e/customer-language.spec.ts` | every customer route in Telugu on android and iphone: no English left on the page | E2E |
| AC-2 | `*-language.test.tsx` | parlour, service, package, review and photo data appear exactly as typed in Telugu | component |
| AC-3 | `flow-language.test.tsx`, `after-request-language.test.tsx`, e2e | in Telugu, validation messages show and the flow works menu → time → details → Review & request → status | component + E2E |
| V-1 | `src/i18n/customer-text.test.ts` | fails on English typed into a customer screen (JSX text, `aria-label`, `placeholder`, `title`, `alt`, and the UI kit's `label`/`message` props) | unit |
| V-2 | `*-language.test.tsx` | counts pick the plural form per language; split sentences (booking rules) read whole | component |
| V-3 | PR body + `e2e/customer-language.spec.ts` (`LNG_SHOTS`) | 360 px screenshots of every customer screen in Telugu, marked AI draft, not reviewed | E2E + PR |

### States

Each screen's loading, empty, error and success states are covered in the group tests, in Telugu.

### Decisions (market practice, recorded here)

- **Gallery photo alt texts and categories** (`web-ui/gallery/photos.json`): placeholder data the owner replaces with
  real photos (C-008); shown as written, like owner content. No `alt_te` fields.
- **iPhone menu names** ("Share", "Add to Home Screen") stay as Apple shows them on an English iPhone.
- **Telugu words** follow LNG-001's merged drafts where they overlap (సేవలు, చిరునామా, విరామం, మూసి ఉంటుంది).
- **Owner fallback "Loading"** in `routes.tsx` and the owner-only texts in shared helpers stay English (LNG-003).

### Risks

| Risk | Caught by |
|---|---|
| English output changes by accident | existing English tests unchanged |
| A text missed | V-1 scan plus `englishLeft` on every rendered screen and route |
| Owner screens turn Telugu | helpers default to `'en'`; owner area held in English by LNG-001; owner tests unchanged |
| Telugu breaks the layout | LNG-001's `language-layout` checks plus the new e2e screenshots at 360 px |

### Out of scope

- Owner screens → LNG-003. Pushes, reminders, WhatsApp pre-filled texts, bell item titles, calendar file → LNG-004.
- The native-speaker review of the Telugu drafts → go-live item in `docs/GO-LIVE.md`.

## Progress

- 1 Jan 03:10: V-1 scan written and seen failing on 24 customer files before any screen changed.
- Groups' Telugu component tests written first and seen failing before each conversion: A 19/19, B 21/23, C 25/26,
  D 13/15 failed (the passes guard existing behaviour: owner area English, pure translate checks).
- Review fixes: the three switch/V-2 tests in `flow-language.test.tsx` failed (3/3) against the committed
  MenuPage/BookDetails/selection/phone, then passed.
- Unit suite: 948/948 pass; one run showed an unhandled rejection in the untouched ADM-004
  `owner/customers/history.test.tsx` under load, which passes 3/3 alone (flake, not this change).
