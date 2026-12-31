# Go-live runbook

The steps that put the app on the internet for customers, in order. Each step says **who** does it,
the **exact** command or console path, and the **evidence** to record before ticking it (who, when,
what was seen). Each item names the clarification that explains it.

Ground rules, all from the hard constraints:
- **₹0, no credit card anywhere.** Firebase stays on **Spark**; Cloudflare stays on the free plan. If a
  console asks for a card or offers Blaze, stop: that path is not used.
- **The person signs in and handles every password and key.** Claude never signs in, never creates
  accounts and never sees a key or password (D-007). Nothing secret is written in this file or committed.
- Commands are PowerShell, run from the repo root unless a step says otherwise. `<id>` is the real
  Firebase project ID chosen in step 1.

Needs in `dev` first:
- the hosting config and `deploy-web` task (go-live P5, chore/hosting-config);
- the production-build guard (go-live P3, fix/build-refuses-demo-config).

Before starting: the details form (name, area, WhatsApp, services, hours, rules) is filled in, and the
decision on **push notifications** is made (see *Known limit* at the end).

## 1. Firebase project (Spark)

- [ ] **1.1 Create the project** — *person*. [console.firebase.google.com](https://console.firebase.google.com)
      → Add project. Name it after the parlour, turn **off** Google Analytics, and stay on the Spark plan (C-009).
      *Evidence:* the project ID `<id>`, and the plan shown as Spark.
- [ ] **1.2 Create Firestore** — *person*. Build → Firestore Database → Create database → **Production mode**,
      location **`asia-south1` (Mumbai)**. The location can never be changed later.
      *Evidence:* the location shown on the Firestore page.
- [ ] **1.3 Turn on the three sign-in methods** — *person*. Build → Authentication → Get started →
      Sign-in method, and enable all three. A missing one fails silently for that group of users:
      - **Email/Password**, for the owner;
      - **Anonymous**, for guest booking requests;
      - **Google**, for customers, with the parlour's support email.

      *Evidence:* all three shown as Enabled.
- [ ] **1.4 Register the web app** — *person*. Project settings → General → Your apps → Web (`</>`),
      nickname "parlour-web", **without** Firebase Hosting setup (`firebase.json` already has it).
      Copy the config values into a new, git-ignored file `web-ui/.env.production`:

      ```
      VITE_FIREBASE_API_KEY=<apiKey>
      VITE_FIREBASE_AUTH_DOMAIN=<id>.firebaseapp.com
      VITE_FIREBASE_PROJECT_ID=<id>
      VITE_FIREBASE_APP_ID=<appId>
      VITE_WORKER_URL=
      ```

      These values are public, not secret, but the file stays uncommitted (`.gitignore` ignores `.env.*`).
      Leave `VITE_WORKER_URL` empty until step 6.
      *Evidence:* `git status` doesn't list the file.

## 2. Rules, indexes and the app

- [ ] **2.1 Sign in to the Firebase CLI** — *person*, with the parlour's Google account:

      ```powershell
      npx --yes firebase-tools@15.38.1 login
      ```

- [ ] **2.2 Build for the real project** — *person or Claude*. The production build refuses a missing or
      `demo-` project (go-live P3). The task builds only and **prints** the deploy command; it never deploys
      (go-live P5):

      ```powershell
      python tools/run.py deploy-web --project <id>
      ```

      *Evidence:* "Built web-ui/dist. Nothing was deployed", followed by the printed command.
- [ ] **2.3 Deploy hosting, rules and indexes** — *person*. Run the printed command:

      ```powershell
      npx --yes firebase-tools@15.38.1 deploy --only hosting,firestore --project <id>
      ```

      *Evidence:* "Deploy complete!", the Hosting URL `https://<id>.web.app`, and the indexes shown as
      **Enabled** under Firestore → Indexes. Building them can take a few minutes.

## 3. The owner's account (G4)

The security rules don't let the app create a `users` record (`firestore.rules`, `match /users/{uid}`),
so the first owner is made by hand, once.

- [ ] **3.1 Create her sign-in** — *the owner, or the person with her*. Authentication → Users → Add user,
      with her email and a password **she** types. Copy the **User UID**.
- [ ] **3.2 Give her the owner role** — *person*. Firestore → Start collection `users` → Document ID =
      that UID, with these fields:
      - `role` (string) = `owner`;
      - `email` (string) = her email.

      *Evidence:* she signs in on `https://<id>.web.app/owner` and sees the owner home.

## 4. Parlour details

- [ ] **4.0 Or all at once: the launch seed** (go-live P1) — *person*, instead of typing 4.1 and 4.2 by hand.
      Copy the details form into `web-ui/scripts/launch-data.mjs` and set `READY = true`, then from `web-ui`:
      `node scripts/launch-seed.mjs --project <id> --dry-run` (checks the data; no sign-in), then
      `npx firebase-tools@15.38.1 login` (she or the developer signs in), then
      `node scripts/launch-seed.mjs --project <id>`. It writes settings, categories, services, packages and
      offers once, and refuses if the project already has any of them. `--force` replaces only its own
      documents, but the **whole** `settings/parlour` document, so fields typed there by hand are lost.
      With no `firebase login`, the CLI falls back to Google's default credentials (gcloud or
      `GOOGLE_APPLICATION_CREDENTIALS`) if this computer has any: sign in first so it writes as the right account.
      *Evidence:* it prints "Wrote <id>: …", and the home page and menu show the details.
- [ ] **4.1 Contact details** — *person*. These have no owner screen yet (go-live P6), so they are typed in
      the console: Firestore → collection `settings` → document `parlour` (create it if missing), string
      fields as in the details form:
      - `name`;
      - `tagline`;
      - `area` ("Locality, City", used for Get directions, C-049);
      - `whatsapp` (+91 and 10 digits).

      *Evidence:* the home page shows them, and Call and WhatsApp open the right number.
- [ ] **4.2 Everything else, on her phone** — *the owner*. Owner → Settings → Hours (opening hours, breaks,
      weekly off), Days off, Rules (booking window, notice, slot step, expiry, cancellation, capacity C-001),
      Categories, Services, Packages, Offers. Until hours are saved the parlour shows as closed, with no bookable times.
      *Evidence:* the customer's Book screen offers free times on an open day.
- [ ] **4.3 Gallery** — *person*. Real photos through `python tools/run.py gallery` (steps in
      `tools/gallery.py`), then build and deploy again (2.2 and 2.3). The compressed photos are committed
      and **the repository is public**, so use only photos the parlour and every customer shown agree to
      show publicly.

## 5. Lock down the browser key (G8, recommended, ₹0)

- [ ] *Person.* [Google Cloud console](https://console.cloud.google.com) → the project → APIs & Services →
      Credentials → the "Browser key" → Application restrictions: **Websites**, add:
      - `https://<id>.web.app/*`
      - `https://<id>.firebaseapp.com/*`

      Save.
      *Evidence:* the app still signs in and loads on `https://<id>.web.app`.

## 6. The Worker: expiry, reminders and pushes (C-010, C-044, C-066)

- [ ] **6.1 Cloudflare account** — *person*. Free plan, email only, no card. In `worker/`:

      ```powershell
      cd worker; npx --no-install wrangler login; cd ..
      ```

- [ ] **6.2 The service-account secret** — *person only; Claude never handles the key*. Firebase console
      → Project settings → Service accounts → Generate new private key (a JSON file). Then in `worker/`:

      ```powershell
      cd worker; npx --no-install wrangler secret put FIREBASE_SERVICE_ACCOUNT; cd ..
      ```

      Paste the whole JSON when asked, then **delete the downloaded file**. The key must allow Firestore
      and Cloud Messaging; the default Firebase Admin SDK account does both.
      *Evidence:* `npx --no-install wrangler secret list` (in `worker/`) shows `FIREBASE_SERVICE_ACCOUNT`.
- [ ] **6.3 Deploy the Worker** — *person*. In `worker/`, with the real project and the app's address
      given at deploy time (they are public values):

      ```powershell
      cd worker
      npx --no-install wrangler deploy --var VERSION:$(git rev-parse --short HEAD) --var FIREBASE_PROJECT_ID:<id> --var ALLOWED_ORIGIN:https://<id>.web.app --var APP_URL:https://<id>.web.app
      cd ..
      ```

      *Evidence:* the printed URL `https://parlour-worker.<sub>.workers.dev`, and the cron `*/15 * * * *` (C-091).
      Opening `<worker URL>/health` shows `{"ok":true,"version":"<sha>"}`.
- [ ] **6.4 Point the app at the Worker** — *person*. Put the Worker URL into `VITE_WORKER_URL` in
      `web-ui/.env.production`, then repeat **2.2 and 2.3**.
- [ ] **6.5 The jobs run** — *person*. `cd worker; npx --no-install wrangler tail; cd ..` for up to 15 minutes.
      *Evidence:* one cron run logs no "not configured" line.

## 7. Smoke test on the deployed site (G12)

On a real phone, at `https://<id>.web.app`:

- [ ] Home loads with the parlour's name, and typing `https://<id>.web.app/menu` directly opens the menu
      (the hosting rewrite, P5).
- [ ] Caching headers (P5; the local emulator doesn't apply them). Each must print `Cache-Control: no-cache`:

      ```powershell
      curl.exe -sI https://<id>.web.app/menu
      curl.exe -sI https://<id>.web.app/sw.js
      ```

      A file under `/assets/` must print `max-age=31536000`. If `/menu` lacks `no-cache`, change the
      first `hosting.headers` source in `firebase.json` to `**` through a `fix/` PR.
- [ ] As a guest, request a time → the owner sees it under Requests → she confirms → the customer's
      booking shows Confirmed, with a bell item.
- [ ] A request left unanswered expires after the expiry time, on the cron (step 6.5).
- [ ] `<worker URL>/health` shows the deployed version.

## 8. Checks before sharing

- [ ] **Telugu reviewed by a native speaker in the family** (C-078). Every Telugu text is an AI draft
      until then:
      - the app's message files (`web-ui/src/i18n/messages/*.te.ts`; LNG-001 drafted the home page, header, tab
        bar and the Language row);
      - the owner screens;
      - every push, reminder, morning summary and WhatsApp text (LNG-001, LNG-002, LNG-003, LNG-004).

      Review it on a phone, using the screenshots and message lists attached to those PRs. Fix any
      wording through a `[BUG]` issue and a `fix/` branch.
- [ ] **"Add to calendar" (CX-009) and "Add to home screen" (CX-013) on a real iPhone** (C-080), in Safari
      and in the installed app, on the deployed site. Playwright WebKit can't install the app or open Calendar.
- [ ] **iPhone installed-app Google sign-in** (C-015). If the pop-up fails there, raise a `[BUG]` for the
      redirect fallback.
- [ ] **Free-tier limits** re-checked on each provider's pricing page ([technology.md](../specs/technology.md)).

## 9. Share (G11)

- [ ] The link `https://<id>.web.app`, and a QR code for it from any free, offline QR generator. Check
      that it scans on an Android phone and an iPhone before printing.

## Known limit: push notifications to phones (G10)

The Worker can send pushes, but nothing yet registers a phone for them (no FCM token, `pushTokens/` stays
empty, C-066 item 4). Until a follow-up story is built, no push, reminder or morning summary reaches a
phone. The in-app bell, request expiry and the WhatsApp buttons work without it. **Decision for the
person:** launch without phone notifications, or wait for that story.
