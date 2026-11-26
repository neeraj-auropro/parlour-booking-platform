# Technology

| Need | Choice | Free-tier note |
|---|---|---|
| App | React + TypeScript + Vite, installable PWA | — |
| Styling | Tailwind CSS + a small design-token file | — |
| Auth | Firebase Authentication (Google, email/password) | Spark plan, no card. No phone OTP (SMS costs). |
| Database | Cloud Firestore | Spark daily limits are far above one parlour's use |
| Hosting | Firebase Hosting (or GitHub Pages) | Free subdomain, HTTPS included |
| Push | Firebase Cloud Messaging | Free |
| Server jobs | Cloudflare Workers + Cron Triggers | Free plan, no card. Holds the FCM service-account secret. |
| Images | Optimised files in the repo for v1 | Firebase Storage now needs the paid Blaze plan; see D-002 |
| Tests | Vitest, Firebase Emulator Suite (rules + transactions), Playwright (phone viewports) | — |
| Quality | ESLint, Prettier, TypeScript strict, Lighthouse ≥ 90 on mobile | — |

Free-tier limits change. Re-check each provider's pricing page before launch and record it in `knowledge/decisions/`.
