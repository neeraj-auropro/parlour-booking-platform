# Implementation review: LNG-001 Language framework and switch
**Status**: Done
**Branch**: story/LNG-001-language-switch  ·  **Issue**: #136  ·  **PR**: —

## Plan

**Approved by the parent session for the person on 2026-12-31** ("I approve it"), with Q1–Q3 answered yes on
2026-12-29: (1) the pinned `@fontsource-variable/noto-sans-telugu` dependency, Telugu subset only; (2) home page text,
tab bar, header and the profile language row are in LNG-001; (3) owner area and owner sign-in stay English
(`lang="en"`) until LNG-003. Market-practice decisions (no i18n library, font stack) recorded at push time with the
next free C-numbers. Key and message conventions: see "Conventions" at the end.
Prepared 2026-12-29 from dev `2385825`; re-checked 2026-12-31 against dev `1bd5b38` (below) and `27b181a` (ADM-004).

---

### Questions (answered yes, see above; Q4 decided by market practice)

1. **New npm dependency: `@fontsource-variable/noto-sans-telugu` 6.0.0** (licence **OFL-1.1**, SIL Open Font
   License, free; 706 kB packed and 751 kB in `node_modules`). It is the same publisher and form as the Inter and
   Fraunces packages already installed, and it costs ₹0 with no requests to Google. **The built app ships one
   file from it**: the Telugu-subset variable font `noto-sans-telugu-telugu-wght-normal.woff2`, **121,312 bytes**.
   I declare it myself with `unicode-range`, without importing the package's CSS, so its Latin subsets are never
   emitted. That number comes from `npm pack --dry-run`, so nothing was installed.
   *Alternative with no dependency:* commit that one woff2 file and the OFL text under `web-ui/src/styles/fonts/`.
   **I recommend the dependency**: it matches FND-003, and `npm audit` and version pinning cover it.
2. **Home page text in this story.** AC-6 checks Telugu "on the header, the picker, the profile and the home page",
   but translating screens is LNG-002's job, and §3 says "nothing else". AC-6 can't be met unless the home page has
   Telugu text, so **I plan to move the home page's own text into the message files here**: the hero, the hours and
   open-now badge, call/WhatsApp, the offers countdown, and the "What customers say" section. I also move the tab
   bar labels, the header and the profile language row. LNG-002 then does every other customer screen, including
   the install help and offline notice, which C-082's file split allows. Recorded as a C-0xx decision. OK?
3. **Owner screens until LNG-003.** The owner's choice is LNG-003's (`users/{uid}.language`). If a phone chose
   Telugu, `/owner` would show English text under `<html lang="te">`, which breaks V-4. **Plan:** the owner area and
   the owner sign-in stay English and set `lang="en"` until LNG-003 changes that one line. OK?
4. Nothing else blocks the plan. Decisions I made by market practice, to record (no question needed):
   - **No i18n library.** About 150 lines of our own code: `translate`, `Intl.PluralRules`, `Intl.DateTimeFormat`.
     That adds 0 kB of dependencies to the entry chunk, which protects CX-001's 2-second goal. react-intl or
     i18next would add 15–40 kB for features we don't need.
   - **Fonts.** The story says "system fonts with Noto Sans Telugu", but the app's fonts are already self-hosted
     Inter and Fraunces (FND-003). Noto Sans Telugu joins the stack between them and the system fonts. That stays
     ₹0 and matches the intent of V-5.
   - **Interim screens.** After LNG-001 and before LNG-002, other customer screens show English text when Telugu is
     chosen. That's acceptable before launch, and LNG-002 finishes them. The language button is real from day one.

---


### Approach

The language lives in one React context, `I18nProvider`, mounted in `main.tsx` above the router and the error
boundary, so every screen, including the error and not-found screens, re-renders in place when it changes. No
state is lost and the page never reloads (AC-2). The context's default value is English, so the ~590 existing unit
tests, which render without a provider, keep working.

**Message files.** Text comes from per-area files `web-ui/src/i18n/messages/{shared,customer,owner,messages}.{en,te}.ts`,
holding flat keys (CONVENTIONS.md). The `te` files are typed against `en`, so a missing or extra key fails `tsc`.
A V-1 test checks the same thing at runtime, and also checks empty texts, placeholders, plural pairs and key
uniqueness. `translate(lang, key, params)` is pure, so the Worker (LNG-004) can import it as it imports
`web-ui/src/shared/*`. `format.ts` gives money, number, date and time per language. English output stays exactly as
today (`₹1,500`, `Sun 20 Dec`, `4:45 PM`); Telugu comes from `Intl` with `te-IN`, which uses digits 0–9 (C-082).

**Choosing the language** is one pure function (V-2): the record's `language`, then this phone's choice
(`localStorage['parlour-lang']`), then the first browser language that is `en` or `te`, then English. Unknown codes
are skipped silently.
- **Before React paints**, a few lines in index.html's existing inline script set `<html lang>` from the phone's
  choice or the browser, so there is no wrong-language flash and no font swap.
- **Reading the record.** A small `LanguageSync` component sits beside the bell in `CustomerLayout`, in its own lazy
  chunk, so Firebase never delays the home page (CX-001). Once a session exists it reads `customers/{uid}`. If the
  record holds a valid `language` that differs, the app switches to it and stores it on the phone (AC-4, another phone).
- **Saving on a change.** When she changes the language and a record exists, it writes `{ language }` to that
  record (AC-4). A visitor with no record keeps the choice on the phone only. Her first record gets it with LNG-004
  AC-4; the rules allow that now.
- **Sign-out** keeps the phone's choice: the key starts with `parlour-`, not `parlour:`, so `clearLocalData` leaves it
  (V-2). A guest who links Google keeps her uid and record, and so her language (D-008).

**The picker** (AC-2, C-082).
- **Header button:** in `CustomerLayout`, left of the bell, shown signed in or not. It is a 44 px pill with a globe
  icon and the current language's own name ("English" / "తెలుగు"), `aria-haspopup="menu"`. It opens a small menu
  of two `menuitemradio` items, each named in its own script with `lang` on the item, so a screen reader pronounces
  it right. Escape or a pick closes the menu and returns focus to the button.
- **Me row:** a "Language" row on the Me tab, in both the signed-in profile and the sign-in card. It is a radio
  group with the same two options, and a pick applies at once.

**Fonts** (V-5). One `@font-face` for "Noto Sans Telugu Variable" (`font-weight 100 900`, `font-display swap`),
whose `src` is the package's Telugu-subset woff2 (Vite fingerprints it into `assets/`). It uses `unicode-range`
copied from the package's own index.css: Telugu block U+0C00–0C7F plus its few joiners and marks.
- The family is added to `--font-body` after Inter and to `--font-display` after Fraunces. Browsers fetch it only
  when a Telugu character is drawn, so an English load requests nothing.
- CX-013's service worker precaches every built file, so it fetches the font after load, and Telugu works offline.

**The prototype first** (V-7, AI-RULES 8). In the same PR and in an earlier commit, `mocks/personas-prototype.html`
gains the header language button and menu on customer screens, and the Language row on `#profile` and `#sign-in`.

**Playwright** (V-6) gains `tablet` (Chromium, 768×1024, touch) and `laptop` (Desktop Chrome, 1280×800) projects.
They run only `language-*.spec.ts`, so the existing suite is not doubled.

### Files

| File | Change |
|---|---|
| `mocks/personas-prototype.html` | V-7: the header language button and menu on customer screens; the "Language" row on `#profile` and `#sign-in`. First commit |
| `web-ui/package.json`, `package-lock.json` | `@fontsource-variable/noto-sans-telugu` `6.0.0` pinned exactly, **if Q1 is approved** |
| `web-ui/src/i18n/languages.ts` (new) | `LANGUAGES`, `Language`, `isLanguage`, `NATIVE_NAME`, `LOCALE`, `LANG_KEY = 'parlour-lang'` |
| `web-ui/src/i18n/translate.ts` (new) | `translate(lang, key, params?)`: `{name}` placeholders, `_one`/`_other` plurals via `Intl.PluralRules`, falls back to English (never '' or the key) |
| `web-ui/src/i18n/format.ts` (new) | `formatter(lang)` → `money`, `number`, `date`, `dateLong`, `time`, `weekday`, `month`; parlour time; English byte-identical to today |
| `web-ui/src/i18n/catalogue.ts` (new) | Merges the area files; `MessageKey` type |
| `web-ui/src/i18n/messages/{shared,customer,owner,messages}.{en,te}.ts` (new, 8 files) | `shared`: `lang.*`, `nav.*`, `common.*`; `customer`: `home.*`, `profile.language*`; `owner` and `messages`: empty, with the draft header, so LNG-002…004 only add to their own files |
| `web-ui/src/i18n/choose.ts` (new) | `chooseLanguage({ record, stored, browser })` (V-2 order); `readStored()` and `store()`, both safe if storage throws |
| `web-ui/src/i18n/I18nProvider.tsx`, `useI18n.ts`, `index.ts` (new) | Context `{ lang, setLanguage, t, fmt, onChoose }`; English default with no provider; sets `document.documentElement.lang` |
| `web-ui/src/i18n/T.tsx` (new) | `<T k=… link={…} />` for the `<tag>…</tag>` texts (CONVENTIONS §4). Only if a home-page sentence needs it; otherwise left out |
| `web-ui/src/i18n/LanguagePicker.tsx` (new) | `LanguageButton` (header menu) and `LanguageRow` (Me radio group) |
| `web-ui/src/i18n/languageStore.ts`, `firebaseLanguageStore.ts` (new) | `load(uid)` → `{ exists, language }` and `save(uid, lang)` → `updateDoc(customers/{uid}, { language })`; context for fakes |
| `web-ui/src/i18n/LanguageSync.tsx` (new, lazy) | Record → app on session; app change → record when the record exists |
| `web-ui/src/test/i18n.tsx` (new) | `renderInLanguage(lang, ui)` for tests |
| `web-ui/src/main.tsx` | Wraps the app in `<I18nProvider>` |
| `web-ui/index.html` | The inline script sets `<html lang>` from `parlour-lang` or `navigator.languages` before the app loads |
| `web-ui/src/app/CustomerLayout.tsx` | Header: `LanguageButton` and the lazy `LanguageSync`; tab labels via `t('nav.*')` |
| `web-ui/src/account/MePage.tsx`, `Profile.tsx` | The `LanguageRow` in both Me states |
| `web-ui/src/home/HomePage.tsx`, `openNow.ts`, `offers.ts`, `reviews.ts` | Home text via `t`/`fmt` (Q2). `openNowLabel` and the countdown return text through `translate(lang, …)` with plurals; the review stars' label is a key. English output unchanged |
| `web-ui/src/booking/availability.ts`, `blocks.ts`, `booking/selection.ts`, `owner/services/checkService.ts` | `timeLabel`, `shortDate` and `rupees` become wrappers over `formatter('en')` (same output; screens move to `fmt` in LNG-002/003) |
| `web-ui/src/owner/OwnerLayout.tsx`, `OwnerSignIn.tsx` | Q3: `<FixedLanguage lang="en">` until LNG-003 |
| `web-ui/src/styles/tokens.css`, `index.css` | `@font-face` (Telugu subset, `unicode-range`); Noto Sans Telugu added to `--font-body` and `--font-display` |
| `firestore.rules` | `customers/{uid}`: `language` allowed on create, in the details update, and as a language-only update (below) |
| `specs/architecture.md` | Data model: `language` gets its values (`'en' \| 'te'`) next to the field already listed (V-3). Not a generated file |
| `web-ui/playwright.config.ts` | V-6: `tablet` and `laptop` projects (`testMatch: /language-.*\.spec\.ts/`); `android` and `iphone` unchanged |
| `web-ui/e2e/language-switch.spec.ts`, `language-layout.spec.ts` (new) | AC-1…AC-4, AC-6, V-2, V-4 |
| `web-ui/e2e/home-speed.spec.ts`, `install.spec.ts` | V-5: no Telugu font on an English load; Telugu offline in the installed build |
| `web-ui/tests/rules/language.test.ts` (new) | AC-4, V-3 |
| `web-ui/tests/unit/fonts.test.ts`, `playwright-projects.test.ts`, `prototype-language.test.ts` (new) | V-5, V-6, V-7 |
| `web-ui/src/i18n/*.test.ts(x)` (new) | AC-1, AC-2, AC-3, AC-5, V-1, V-2, V-4 |
| `web-ui/tests/unit/tokens.test.ts` | Accept the new family in the font tokens, if its check lists them |
| `knowledge/clarification-index.md` | C-0xx (next free in `clarification-claims.md`): Q1–Q4 answers and the decisions above |
| `docs/GO-LIVE.md` | Adds that LNG-001's Telugu strings are drafts (the native-speaker item already exists; add this story's file list) |
| `execution/…/language-switch/screenshots/` | AC-6 at 360/768/1280 px and the iPhone; picker open |

### Data & rules

- **Read:** `customers/{uid}.language` (her own get, already allowed). **Write:** `customers/{uid}.language` by her.
- **Rule change** (`match /customers/{uid}`):
  - create: keys `hasOnly([... 'language'])` and `validLanguage(data)`.
  - The existing details update: `affectedKeys` may also include `language`, plus `validLanguage`.
  - New branch: `isSelf(uid) && affectedKeys().hasOnly(['language']) && request.resource.data.language in ['en', 'te']`,
    with **no `updatedAt` and no `validDetails`**. Otherwise a Google-linked customer whose record still says
    `guest: true` could never change language (`validDetails` compares `guest` with the sign-in provider).
  - `validLanguage(d) = !('language' in d) || d.language in ['en', 'te']`.
  - Owner, other customers, signed out: unchanged (denied).
- **No transaction:** one field, last write wins, nothing derived from it.
- **Server timestamps:** a language-only write changes no timestamp (`updatedAt` is about her details).
- **No personal data:** `customers` is private (her and the owner).

### Tests

| ID | File | Title starts | Asserts | Level |
|---|---|---|---|---|
| AC-1 | `src/i18n/choose.test.ts` | `AC-1:` | `te-IN, en` → te; `en-IN, te` → en; `hi-IN, fr` → en; `[]` → en | unit |
| AC-1 | `e2e/language-switch.spec.ts` | `AC-1:` | Fresh context, `navigator.languages` set by init script: `te-IN,en` → Telugu home, `lang="te"`; `en-IN,te` → English | e2e (android, iphone) |
| AC-2 | `src/i18n/LanguagePicker.test.tsx` | `AC-2:` | Header menu and Me row: pick Telugu → the home and header text change at once; typed profile name kept; `replaceLocation` and reload never called; options named "English" and "తెలుగు" with `lang`; Escape returns focus; axe clean | unit |
| AC-2 | `e2e/language-switch.spec.ts` | `AC-2:` | Signed out: header → తెలుగు → Telugu without navigation (a `window` marker survives); Me row back to English; text typed on Me kept | e2e (android, iphone) |
| AC-3 | `src/i18n/choose.test.ts` | `AC-3:` | The stored choice beats the browser | unit |
| AC-3 | `e2e/language-switch.spec.ts` | `AC-3:` | Choose Telugu, open a new page in the same context → Telugu | e2e |
| AC-4 | `src/i18n/LanguageSync.test.tsx` | `AC-4:` | Fake store: a change with a record → `save(uid, 'te')`; without a record → no write; on session, the record's `te` beats a stored `en` and is stored on the phone; a save failure keeps the screen in the chosen language | unit |
| AC-4 | `tests/rules/language.test.ts` | `AC-4:` | Customer and guest set their own `language` (create with details; language-only update; Google-linked record with `guest: true`) | rules |
| AC-4 | `e2e/language-switch.spec.ts` | `AC-4:` | Emulator Google user with a record: switch → REST read shows `language: 'te'`; a second context (another phone, English browser) signs in → Telugu | e2e |
| AC-5 | `src/i18n/format.test.ts` | `AC-5:` | en: `₹1,500`, `₹1,00,000`, `Sun 20 Dec`, `4:45 PM` (unchanged); te: same money and digits, Telugu day and month names, 12-hour; Asia/Kolkata whatever `TZ` is; no Telugu digits U+0C66–0C6F | unit |
| AC-5 | `e2e/language-layout.spec.ts` | `AC-5:` | Telugu home: open-now time and offer countdown use 0–9 and Telugu words | e2e |
| AC-6 | `e2e/language-layout.spec.ts` | `AC-6:` | Telugu header, open picker, Me and home on android, iphone, tablet and laptop: `document.fonts.check('16px "Noto Sans Telugu Variable"', 'తెలుగు')` is true and its FontFace is `loaded`; page `scrollWidth ≤ innerWidth`; no text element clipped (`scrollWidth ≤ clientWidth` where overflow hides); header controls' boxes don't intersect; screenshots | e2e (4 projects) |
| V-1 | `src/i18n/catalogue.test.ts` | `V-1:` | For every area: each `en` key in `te` and not empty; no `te`-only key; same `{placeholders}`; `_one`/`_other` both present; keys unique across areas and matching the CONVENTIONS pattern; `translate` falls back to English, never '' or the key | unit |
| V-2 | `src/i18n/choose.test.ts` | `V-2:` | Record > phone > browser > en; `hi`, `fr`, `''`, `42`, `null` and throwing storage → English, no throw | unit |
| V-2 | `src/auth/firebaseBackend.test.ts` (or `choose.test.ts`) | `V-2:` | `clearLocalData` removes `parlour:*` but keeps `parlour-lang` | unit |
| V-2 | `e2e/language-switch.spec.ts` | `V-2:` | Signed-in Telugu → sign out → still Telugu; a guest with a record (`te`) links Google → still Telugu (same uid) | e2e |
| V-3 | `tests/rules/language.test.ts` | `V-3:` | `en`/`te` only (`hi`, `EN`, `1` denied); only her own (other customer, guest on another uid and signed out denied; the owner may not write `language`); a language-only update can't carry other keys; name/phone rules unchanged with `language` alongside | rules |
| V-4 | `src/i18n/I18nProvider.test.tsx` | `V-4:` | `<html lang>` follows every switch; the owner area keeps `en` (Q3) and restores it on leaving; `tests/unit` reads index.html: the inline script sets `lang` from `parlour-lang` or the browser | unit |
| V-4 | `e2e/language-switch.spec.ts` | `V-4:` | `html[lang]` is `te` or `en` after load and after every switch | e2e |
| V-5 | `tests/unit/fonts.test.ts` | `V-5:` | CSS has exactly one Telugu `@font-face`, `unicode-range` covering U+0C00–0C7F, `src` the Telugu subset; no import of the package's CSS; the package's licence is OFL-1.1 | unit |
| V-5 | `e2e/home-speed.spec.ts` | `V-5:` | English production load: no request matching `noto-sans-telugu`; the 2-second check still passes; a Telugu load fetches exactly one Telugu woff2 | e2e (android) |
| V-5 | `e2e/install.spec.ts` | `V-5:` | Installed build, service worker ready, offline, Telugu chosen → reload → the Telugu font is loaded (from cache) | e2e (android) |
| V-6 | `tests/unit/playwright-projects.test.ts` | `V-6:` | The config has `tablet` 768 px and `laptop` 1280 px projects and they match `language-layout.spec.ts`; `android` and `iphone` unchanged | unit |
| V-7 | `tests/unit/prototype-language.test.ts` | `V-7:` | The prototype has the header language menu with "English"/"తెలుగు" and a Language row in `#profile` and `#sign-in` | unit |

**Red first.** Every test above is written and run against stubs before the code, and seen failing (unit, rules and
e2e on both phones, tablet and laptop).

**Mutation check**, each one to be caught:
- the priority order flipped;
- `hi` accepted;
- the `parlour-lang` key renamed to `parlour:lang`;
- the `lang` attribute not updated;
- the `te` fallback returning the key;
- placeholder check removed;
- `unicode-range` removed;
- the record not written on a change;
- the record written with no record existing;
- rules: `'hi'` added to the allowed list;
- rules: language-only branch allowing `name`;
- format: `te` money without Indian grouping;
- the time zone taken from the phone.

### States

- **Loading:** text renders at once from the phone or browser choice, because the message files are in the entry
  chunk (only `shared` and `customer` are imported there; `owner` loads with the owner chunk). The record read
  happens after paint and switches only if it differs. There is no spinner for the language.
- **Empty:** a first visit with no choice uses the browser language (AC-1).
- **Error:**
  - If the record read fails, the phone's choice stays and nothing is shown.
  - If the record write fails, the screen stays in the chosen language and the phone keeps it. The next change, or
    the next session that finds the record different, tries again. Nothing scary is shown for a preference
    (market practice).
  - If storage is blocked (private mode), it works for this visit only.
- **Success:** a switch changes text in the same frame; the menu closes and focus returns to the button.

### Risks

- **Wrong-language flash or font swap on load.** The index.html script sets `lang` early, and the home's first
  render uses the same `chooseLanguage`. e2e V-4 checks `lang` straight after load.
- **The Telugu font slows the English home page.** `unicode-range`, plus V-5 e2e on the 2-second budget. Telugu
  first load costs about 121 kB once, then it is cached.
- **Existing tests break because English text changed.** English output stays byte-identical; the full suite
  proves it.
- **Merge conflicts with LNG-002/003/004 running in parallel.** All eight message files exist from LNG-001, and
  each story adds only to its own pair (CONVENTIONS.md).
- **A guest who linked Google can't save her language** (`validDetails` guest check). The separate language-only
  rule branch is tested on exactly that record.
- **Telugu text cut off or overlapping in the header at 360 px.** "తెలుగు" is about as wide as "English" in Noto.
  The button never truncates, and the AC-6 layout checks run on all four projects.
- **Untranslated customer screens show English under `lang="te"`** until LNG-002, which completes them. This is
  stated in the PR and is before launch.
- **Telugu texts are AI drafts.** The file headers, the PR and GO-LIVE say so; nothing claims they are reviewed.

### Out of scope

- Every customer screen other than home, the header, the tab bar and the Me language row; also the install help,
  the offline and not-found screens, and the bell list → **LNG-002**.
- The owner's language (`users/{uid}.language`, Settings) and owner screens → **LNG-003**.
- Pushes, reminders, WhatsApp texts and bell items in the reader's language; the language written into a guest's
  first record when she books → **LNG-004**.
- Translating what the owner or customers type → never (C-083).
- Hindi → dropped (C-078, 28 Dec).
- A wider owner layout for tablets and laptops → C-013, not this story. V-6 only adds the projects.

### Approval

Q1–Q3 answered yes by the parent session on 2026-12-29 (~01:00) for the person: (1) the pinned `@fontsource-variable/noto-sans-telugu` dependency, shipping only the Telugu subset via `unicode-range`; (2) home page, tab bar, header and profile language row move into LNG-001 (record as a decision); (3) owner area and owner sign-in stay English, `lang="en"`, until LNG-003. Also record the market-practice decisions (no i18n library, font stack). C-numbers: take the next free ones at push time. Plan approved under standing approval D-007 once pasted at /plan-story.

---

### Re-check 2026-12-31 against origin/dev `1bd5b38`

- **No change in the plan's scope files**: home (`src/home/*`), `account/MePage.tsx`/`Profile.tsx`, `app/TabBar.tsx`,
  `auth/*` and `main.tsx` are all unchanged since `2385825`.
- **`app/CustomerLayout.tsx`** now takes `children` (the hydrate fallback, #146). `LanguageButton` and
  `LanguageSync` go in the header row in both cases, so the fallback frame shows the button too.
- **`index.html`** has a branding step (`scripts/branding.mjs`, run on predev/prebuild) that only rewrites
  `<title>` and the `apple-mobile-web-app-title` meta, so my separate inline `<script>` for `<html lang>` is safe.
  Hosting has **no CSP** (`firebase.json` only sets Cache-Control), so an inline script needs no hash.
- **`firestore.rules` `customers/{uid}`** is unchanged, so the rule plan stands.
- **`tokens.css`/`index.css`** only gained `--dialog-max-h`/`--spacing-dialog`. The font plan stands.
- **Playwright** has no `tablet`/`laptop` projects on dev yet. ADM-002 takes its tablet and laptop shots with
  `setViewportSize` in `evidence.spec.ts`. LNG-001 adds the projects (`testMatch: /language-.*\.spec\.ts/`), and
  ADM-006 widens `testMatch` when it lands. The ADM-006 session works in parallel, so expect a small conflict in
  `playwright.config.ts`.
- **Font version**: npm `latest` is now **6.0.1**, published 2026-12-30, one day old. **Pin 6.0.0** (2026-12-25, the
  version measured in Q1 and approved) with `npm i -E @fontsource-variable/noto-sans-telugu@6.0.0`. Re-check the
  woff2 size after install (121,312 bytes expected).
- **C-numbers**: C-091 is the highest in the index, and the claims list goes up to C-089. Take the next free number at
  push time (C-092 or later).
- Approval to record in the review file: "Plan approved by the parent session for the person on 2026-12-31".

### Conventions (for LNG-001…004)

Written 2026-12-28 by the LNG-001 prep session. LNG-001 builds the framework in this exact shape, so
LNG-002, LNG-003 and LNG-004 can be planned now. If LNG-001's plan review changes anything here,
this file is updated first and every prep session is told.

Languages: **`en` (English) and `te` (Telugu)** only (C-078; Hindi was dropped on 28 Dec).

### 1. File layout (all under `web-ui/src/i18n/`)

| File | What it holds | Owned by |
|---|---|---|
| `languages.ts` | `LANGUAGES = ['en', 'te'] as const`, `type Language`, `isLanguage(x)`, `NATIVE_NAME` (`English`, `తెలుగు`), `LOCALE` (`en` → `en-IN`, `te` → `te-IN`) | LNG-001 |
| `translate.ts` | Pure functions, no React and no DOM, so the Worker can import them: `translate(lang, key, params?)` and `hasKey` | LNG-001 |
| `format.ts` | Pure formatters per language (§5) | LNG-001 |
| `catalogue.ts` | Merges the area files into one `en` map and one `te` map, and exports `type MessageKey` | LNG-001 |
| `I18nProvider.tsx`, `useI18n.ts` | React context: current language, `setLanguage`, `t`, `fmt`; keeps `<html lang>` in step | LNG-001 |
| `choose.ts` | The order she gets her language: record, then this phone, then the browser, then English (V-2) | LNG-001 |
| `LanguagePicker.tsx` | Header button and menu, and the profile row | LNG-001 |
| `messages/shared.en.ts`, `messages/shared.te.ts` | Words used on both sides: `common.*`, `error.*`, `lang.*`, `nav.*` | LNG-001 (others may append) |
| `messages/customer.en.ts`, `messages/customer.te.ts` | Every customer screen (outside `/owner`) | **LNG-002** (LNG-001 adds the home page and the profile language row) |
| `messages/owner.en.ts`, `messages/owner.te.ts` | Every `/owner` screen, plus the owner sign-in | **LNG-003** |
| `messages/messages.en.ts`, `messages/messages.te.ts` | Pushes, reminders, the morning summary, WhatsApp texts, bell items | **LNG-004** |

LNG-001 creates all eight message files, empty where it has nothing yet, so each later story only adds to
its own pair and the parallel PRs never edit the same file. The Worker imports
`../../web-ui/src/i18n/translate.ts` and the `messages.*` files, as it already imports `web-ui/src/shared/*`.
Those files must stay free of React and the DOM.

### 2. Message file shape

```ts
// web-ui/src/i18n/messages/customer.en.ts
export const customerEn = {
  // ── Home (CX-001) ──
  'home.bookNow': 'Book now',
  'home.openUntil': 'Open until {time}',
} as const

// web-ui/src/i18n/messages/customer.te.ts
// Telugu: AI DRAFT, not yet reviewed by a native speaker (docs/GO-LIVE.md). Never claim otherwise.
import type { customerEn } from './customer.en'
export const customerTe: Record<keyof typeof customerEn, string> = {
  // ── Home (CX-001) ──
  'home.bookNow': 'ఇప్పుడే బుక్ చేయండి',
  'home.openUntil': '{time} వరకు తెరిచి ఉంటుంది',
}
```

- The files are TypeScript objects of flat keys, not JSON, so comments can say which screen a group belongs to.
  `te` is typed against `en`, so a missing or extra key fails `tsc` as well as the V-1 test.
- The values are plain strings: no HTML, no JSX, no functions.
- Keys are grouped by screen, under a `// ── Screen (STORY) ──` comment. **Add a new screen's group at the end
  of the file**, which keeps merge conflicts rare. Keep the same order in `en` and `te`.

### 3. Key names

`<screen>.<item>` or `<screen>.<part>.<item>`: two to four segments, each in **lowerCamelCase**, joined by dots.

| Area file | First segment | Examples |
|---|---|---|
| shared | `common`, `error`, `lang`, `nav`, `a11y` | `common.save`, `common.retry`, `error.offline`, `lang.button`, `nav.home` |
| customer | the screen: `home`, `menu`, `slots`, `details`, `confirm`, `status`, `bookings`, `review`, `rebook`, `gallery`, `profile`, `signIn`, `install`, `bell`, `notFound` | `slots.empty`, `status.step.confirmed`, `details.phone.invalid` |
| owner | **always `owner.`**, then the screen | `owner.today.title`, `owner.requests.decline.reason`, `owner.earnings.topServices` |
| messages | **always `msg.`**, then the channel, then the event | `msg.push.confirmed.title`, `msg.push.confirmed.body`, `msg.whatsapp.toParlour`, `msg.bell.declined` |

The rules:
- The name says what the text is for, not what it says: `slots.empty`, not `slots.noSlotsLeftToday`.
- A key is unique across all four areas (the V-1 test checks this). Never reuse a customer key on an owner
  screen: shared words go in `common.*`.
- Accessible names get their own key ending in `Label`, for example `bell.openLabel` and `gallery.prevLabel`.
- Validation messages end in the check they fail, for example `details.phone.invalid` and `details.name.required`.

### 4. Placeholders, plurals, sentences

- **Placeholders** are `{lowerCamel}` names: `'{name}, your booking is confirmed'`. Every language uses the same
  set of placeholders for a key (V-1). Values are passed already formatted, for example
  `t('home.openUntil', { time: fmt.time('19:00') })`.
- **Plurals**: write the forms as `<key>_one` and `<key>_other`, both in `en` and `te`, and call
  `t('bookings.count', { count: 3 })`. `translate` picks the form with `Intl.PluralRules(LOCALE[lang])`, and
  `{count}` is available in the text. Both English and Telugu use only `one` and `other`.
- **Never build a sentence from translated pieces** (`t('a') + name + t('b')`), because word order differs in
  Telugu. Write the whole sentence as one key with placeholders.
- **A link or bold word inside a sentence** is marked with a tag in the text,
  `'Read our <link>cancellation rules</link>'`, and rendered with `<T k="…" link={(text) => <Link…>{text}</Link>} />`.
  The tag names are lowerCamel. Do this only when the sentence cannot be split naturally.
- **Text the owner or customers type** (the parlour name, services, categories, packages, offers, review
  comments, names, notes) never goes through `t()`. It is shown exactly as typed (C-083).

### 5. Formatting: always `fmt`, never a locale string in a screen

`const { t, fmt, lang } = useI18n()`. Outside React (for the Worker, or pure helpers), use
`formatter(lang)` from `format.ts`.

| Call | `en` (unchanged from today) | `te` |
|---|---|---|
| `fmt.money(1500)` | `₹1,500` | `₹1,500` (Indian grouping, `₹1,00,000`) |
| `fmt.number(n)` | `1,500` | `1,500` (digits 0–9, C-082) |
| `fmt.date('2026-12-20')` | `Sun 20 Dec` | from `Intl.DateTimeFormat('te-IN')`: weekday, day and month |
| `fmt.dateLong('2026-12-20')` | `Sunday 20 December` | the long Telugu form |
| `fmt.time('16:45')` | `4:45 PM` | 12-hour, as `Intl` gives for `te-IN` |
| `fmt.weekday('mon')`, `fmt.month(0)` | `Monday`, `January` | Telugu names |

- Dates are calendar dates (`YYYY-MM-DD`), and times are `HH:MM` in parlour time (Asia/Kolkata). The formatters
  never use the phone's own time zone.
- The **English output stays byte for byte what the app shows today** (`timeLabel`, `shortDate`, `rupees`), so
  no existing English test changes. The old helpers become thin wrappers over `formatter('en')` until each
  screen story switches to `fmt`.
- Never call `toLocaleString`, `toLocaleDateString` or `Intl.*` directly in a screen. Machine formats
  (`en-CA` for ISO dates, `en-GB` for 24-hour keys) are not shown to anyone and stay as they are.

### 6. Logic that produces text

- Stores and pure helpers return **codes and data** (`{ kind: 'declined', reason }`), and the screen turns them
  into text with `t`. Existing helpers that return English (for example `describeBlock`, `notices.ts` and
  `packages.ts` messages) are converted by the story that owns that screen. Each gains a `lang` (or `t`)
  parameter or returns a code.
- Bell items stay stored by kind, never as text, and are shown in the reader's current language (C-084, LNG-004).
- An unknown language code, or a key missing in `te`, falls back to English (`translate`). It is never an empty
  string or the key name. In development a missing key logs one `console.warn`.

### 7. Tests

- Unit tests render in English by default, so existing tests that find English text keep working unchanged.
- To test Telugu: `renderInLanguage('te', ui)` from `src/test/i18n.tsx` (LNG-001 adds it), or wrap the screen in
  `<I18nProvider initial="te">`.
- In Telugu tests, query by role and by `translate('te', key)`, never by a copied Telugu literal. Then a fix to a
  draft translation never breaks a test.
- V-1 (`src/i18n/catalogue.test.ts`, LNG-001) runs over every area file automatically. A new file needs nothing
  extra.
- In e2e, set the language with `page.addInitScript(() => localStorage.setItem('parlour-lang', 'te'))` or with
  the browser locale (`test.use({ locale: 'te-IN' })`).

### 8. Storage names

| Where | Name | Values |
|---|---|---|
| This phone | `localStorage['parlour-lang']` | `'en'` or `'te'` (anything else is ignored). The prefix is `parlour-` (a dash), not `parlour:`, **on purpose**: sign-out (`clearLocalData`) removes every `parlour:` key, and her language must survive sign-out (V-2). |
| Customer | `customers/{uid}.language` (LNG-001) | `'en'` or `'te'` |
| Owner | `users/{uid}.language` (LNG-003) | `'en'` or `'te'` |
| Page | `<html lang>` | `en` or `te`, always the language shown (V-4) |

### 9. Telugu drafts

Every `*.te.ts` file starts with the AI DRAFT comment from §2. PRs list the Telugu texts as drafts for the
family's review (`docs/GO-LIVE.md`), and nothing calls them reviewed.

### 10. The fonts

The font stack is **Inter, then Noto Sans Telugu, then system-ui**, and headings use Fraunces, then Noto Sans
Telugu. The app ships only Noto Sans Telugu's **Telugu subset** (one woff2 file), declared with `unicode-range`,
so an English page never downloads it. Screens add no font rules of their own: Telugu text picks the font up
through the tokens.

## Built

- 2026-12-31 05:14: story picked (issue #136, branch from dev `27b181a`), plan pasted with the approval above.
- `@fontsource-variable/noto-sans-telugu` pinned **6.0.0** (`npm i -E`); the Telugu subset woff2 is 121,312 bytes as
  measured. 6.0.1 (published 2026-12-30) was not taken: one day old. `npm audit` lists only the existing
  `@grpc/grpc-js` (via firebase) and `cross-spawn` advisories, none from the font.
- **Red first, seen failing** against stubs that throw `not implemented`:
  - `src/i18n/choose.test.ts` (AC-1, AC-3, V-2 ×2), `format.test.ts` (AC-5 ×3), `translate.test.ts` (V-1 ×3): 10/10 fail.
  - `tests/unit/fonts.test.ts` (V-5): the @font-face and font-stack tests fail; the "package CSS never imported" and
    "pinned, OFL-1.1" guards pass, as they should before and after.
  - `tests/unit/playwright-projects.test.ts` (V-6): the tablet/laptop test fails; the phones-unchanged guard passes.
  - `tests/rules/language.test.ts` (AC-4, V-3): written, type-checked and linted; **not yet run** (needs the emulator,
    next window).
- 2027-01-01 (window from 00:44): origin/dev unchanged since `27b181a`, nothing to merge.
- **More red first:** `catalogue.test.ts` (V-1, 1 of 10 failing against a throwing `translate`; the per-area data checks
  pass on the data), `I18nProvider.test.tsx` (V-4, AC-1: 4/4), `LanguagePicker.test.tsx` (AC-2: 4/4),
  `LanguageSync.test.tsx` (AC-4: 5/5), `home/home-language.test.tsx` (AC-2, AC-5: 3/3), `tests/unit/language-static`
  (V-4 index.html script fails; V-2 guard passes). 21 failing in all, seen at 00:53.
- **V-7** was written before the prototype edit but first run after it; run against the prototype before commit
  `704c722` (`git show 704c722^:mocks/personas-prototype.html`) it fails, and passes after.
- **Built** (commit `b1ee255` and after):
  - `src/i18n/`: `languages`, `choose`, `translate`, `format`, `catalogue`, message files (8), `useI18n`,
    `I18nProvider` + `FixedLanguage`, `LanguagePicker` (`LanguageButton`, `LanguageRow`), `languageStore`,
    `firebaseLanguageStore`, `LanguageSync` (lazy, its own Suspense boundary).
  - `main.tsx` wraps the app; `CustomerLayout` header button, lazy sync, translated tab bar; `MePage`/`Profile` Language row;
    `HomePage`, `openNow.statusLabel(s, lang)`, `offers.endsInLabel(ms, lang)` (English unchanged by default);
    `OwnerGate` inside `<FixedLanguage lang="en">` (Q3).
  - `index.html` `<script data-lang>`; `index.css` Telugu `@font-face` (Telugu subset, own `unicode-range`);
    `tokens.css` font stacks; `firestore.rules` `customers/{uid}` language (create, details update, language-only branch).
  - Playwright `tablet` 768×1024 and `laptop` 1280×800 projects, matching `language-layout.spec.ts` only.
  - `src/test/fakeAuth.ts` now keeps any number of listeners, as `onAuthStateChanged` does: with one listener the new
    LanguageSync watcher replaced the bell's, which failed `push.test.tsx` V-1 (the bell vanished). Found by the full
    unit run, fixed, 13/13 since.
  - Docs: C-093 (Q1–Q3 answers and the market-practice decisions), `specs/architecture.md` language values,
    GO-LIVE §8 file list.
- **Design note, effect order:** a child's effects run before its parent's, so on a direct visit to `/owner` the
  provider would have set `lang="te"` after the owner area set `en`. The provider keeps a "held" language that
  FixedLanguage sets and releases; tested ("an owner screen opened directly keeps lang=en").
- **Edge case handled:** if she picks a language before her record has loaded, her pick wins and is saved; the record
  does not undo it.
- 2027-01-01, after run 1: the record bug (a Google customer with no record at sign-in, who then saves her details, never
  had her language saved) caught by e2e AC-4 on Android, test added first (`LanguageSync` "a record made after she signed
  in"), seen failing, fixed. An owner-area test (`owner/owner-language.test.tsx`) added after the mutation check showed
  no test caught removing `FixedLanguage`.
- Telugu "Book now" shortened to "బుక్ చేయండి" after the screenshots showed it wrapping on 360 px (the screenshots
  attached were taken just before this one-word change).

## Verified

**Emulator runs (slot-2, `PARLOUR_PORT_BASE=auto`), two in all:**

| Run | What | Result |
|---|---|---|
| 1 (01:05) | rules: `language`, `customers`, `google-link` | 14/14 |
| 1 | e2e: this story's specs plus home-speed, install, profile, home, google-sign-in, open-now, offers (android, iphone; layout also tablet, laptop) | 49 passed, 5 failed: all mine, all fixed (4× layout check counted `.sr-only` text as clipped; AC-4 Android = the record bug above) |
| 2 (01:20) | **red check**: `language.test.ts` against the rules before LNG-001 (`27b181a`) | 3 failed, 2 passed (the two "denied" tests pass on old rules, as they should) |
| 2 | **mutation** `'hi'` allowed in the language-only branch | caught (V-3 "only 'en' or 'te'") |
| 2 | **mutation** language-only branch also allows `name` | caught (V-3 "cannot carry anything else") |
| 2 | **all rules** | **172/172**, 57 files |
| 2 | e2e `language-switch` + `language-layout` on android, iphone, tablet, laptop | 17/18; iPhone AC-4 failed with "Execution context was destroyed" in a raw `page.evaluate` of `<html lang>` (a navigation under WebKit, the dev server); it passed on iPhone in run 1. The `lang` checks now use `toHaveAttribute('lang', …)`, which retries across navigations; that change is proved by CI, not locally (2-run limit) |

Speed (run 1): home usable after **1858 ms** (4G, CPU ×4; budget 2000), and no `noto-sans-telugu` request on that English
load. Install (run 1): installed, offline, Telugu → the font is loaded from the service-worker cache.

**Unit mutation checks** (`lng-mut.sh`, each applied, the i18n tests run, the file restored): 14 of 14 caught after the
owner test was added: priority flipped, `hi` accepted, key renamed `parlour:lang`, `lang` not updated, `te` fallback
returning the key, placeholders not filled, `unicode-range` removed, record not written on a change, record written with
no record, Telugu money without Indian grouping, time zone from the phone, Telugu digits, a placeholder dropped in `te`,
owner area not English.

**Quick checks before push** (head `75b25ef`): lint, format, typecheck, `vite build --mode check` (one Telugu woff2,
121.31 kB; `LanguageSync` chunk 1.28 kB), `tools/run.py generate` no diff, lint-plan passed (69 stories). Pre-push
hook full unit run passed. An earlier full unit run (821) found the `fakeAuth` single-listener problem, fixed above.

**Screenshots** (`screenshots/`): Telugu home, picker open and Me at android 360, iphone, tablet 768 and laptop 1280.

**Per checklist item:**
- AC-1 `choose.test.ts` AC-1, `I18nProvider.test.tsx` AC-1, e2e `language-switch` AC-1 (te-IN / en-IN, both phones).
- AC-2 `LanguagePicker.test.tsx` AC-2 ×4 (menu, keyboard/Escape/focus, Me row, typed text kept, axe), e2e AC-2.
- AC-3 `choose.test.ts` AC-3, e2e AC-3.
- AC-4 `LanguageSync.test.tsx` AC-4 ×6, rules `language.test.ts` AC-4 ×2, e2e AC-4 (REST read shows `te`; record beats a
  phone set to English).
- AC-5 `format.test.ts` AC-5 ×3, `home-language.test.tsx` AC-5 ×2, e2e `language-layout` AC-5 (four sizes).
- AC-6 e2e `language-layout` AC-6 (font loaded, no sideways scroll, nothing clipped, button ≥ 44 px, menu on screen; four
  sizes) and screenshots.
- V-1 `catalogue.test.ts` V-1 (every area: keys, empties, placeholders, plurals, names, uniqueness), `translate.test.ts`.
- V-2 `choose.test.ts` V-2 ×2, `language-static` V-2 (sign-out clears `parlour:` only), e2e AC-4/V-2 (sign-out keeps
  Telugu). Guest who links Google: same uid (D-008), so the same record; rules test writes `language` on a Google record
  that still says `guest: true`.
- V-3 rules `language.test.ts` V-3 ×3 (values, every identity, language-only keys), `specs/architecture.md` values.
- V-4 `I18nProvider.test.tsx` V-4 ×4, `owner-language.test.tsx`, `language-static` V-4 (index.html script run in a VM),
  e2e `lang` after load and every switch.
- V-5 `fonts.test.ts` V-5 ×4, e2e home-speed (no Telugu request, 1858 ms), e2e install (offline Telugu font).
- V-6 `playwright-projects.test.ts` V-6 ×2; projects `tablet` 768×1024, `laptop` 1280×800.
- V-7 `language-static` V-7 (fails on the prototype before `704c722`), prototype commit before the screen code.

## Reviewer record

**/review-pr #172, 2027-01-01 ~01:40**, by a fresh reviewer agent that did not write the code (read-only). The review
is posted on the PR. **Verdict: no blocking findings.** Rules and security are sound: the language-only branch needs
`isSelf`, only the `language` key, and `en`/`te`. Another customer and the owner are refused, and no role field is
reachable. Five should-fix items, all resolved in `643fe55`:

| # | Finding | Resolution | Evidence |
|---|---|---|---|
| 1 | A language picked before her record existed never reached it (the record is created by `saveDetails` without `language`) | `saveDetails` writes the phone's chosen language | `booking/firebaseCustomerStore.test.ts` AC-4 ×2, seen failing first |
| 2 | `changedBy === 'user'` never reset: a pick on a shared phone could overwrite the next account's record | a pick wins only in the session it was made in (`pickedIn`); look-agains guarded | `LanguageSync.test.tsx` V-2 (seen failing first) and "pick while reading" |
| 3 | AC-6 layout check weakened: horizontal only, clamped elements skipped, no overlap check | vertical and horizontal clipping (only `.sr-only` and one-line `.truncate` sideways skipped) and `NO_OVERLAP` | CI (no local runs left) |
| 4 | AC-4 "another phone" simulated in the same browser | second browser context: her sign-in only, `en-IN`, an English choice on that phone | CI |
| 5 | Ticks without evidence | e2e red gap stated at the tick; screenshot one-word lag stated; V-2 guest-link e2e dropped (rules + D-008 cover it); V-5 one-woff2 check built into AC-6 | this record |

Notes acted on: owner `lang="en"` from index.html on a direct `/owner` visit; `unicode-range` limited to
`U+0C00-0C7F, U+0964-0965` (guard in `fonts.test.ts`); Tab returns focus from the menu.

Notes recorded only:
- the menu stays open across the back button;
- LanguageSync mounts twice on first load (harmless);
- Telugu times use Latin AM/PM, for the family's review;
- both catalogues are in the entry chunk (C-093's "0 kB" means dependencies).

**Gap, stated honestly:** the e2e specs were written after the code, so they have no red run. Unit and rules have red
runs, and the rules have two caught mutations.

The five Reviewer boxes in the PR are left for the person (or the parent session acting for them).

## Final state

LNG-001 done on `story/LNG-001-language-switch`. Telugu texts are AI drafts (file headers, GO-LIVE §8). Other customer
screens stay English under Telugu until LNG-002; the owner area stays English until LNG-003.
