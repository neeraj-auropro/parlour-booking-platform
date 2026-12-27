# Go-live checklist

Things that must be done by the person (or with them) before the app is shared with customers.
Tick an item only with evidence (who did it, when, and what was seen). Each item names the
clarification that explains it.

## Content and language

- [ ] **Telugu and Hindi reviewed by a native speaker in the family** (C-078). Every Telugu and
      Hindi text is an AI draft until then: the app's message files (`te`, `hi`), owner screens,
      and every push, reminder, morning summary and WhatsApp text (I18N-002, I18N-003, I18N-004).
      Review on a phone, using the screenshots and message lists attached to those PRs, and fix
      any wording on a `fix/` branch.

## Real-device checks

- [ ] **"Add to calendar" (CX-009) and "Add to home screen" (CX-013) tested on a real iPhone**
      (C-080), in Safari and in the installed app. Until then they are proved only by Playwright
      WebKit at iPhone size.

## Already recorded elsewhere (needs the person's accounts)

- [ ] Real Firebase Spark project created with the person (C-009).
- [ ] Worker service-account secret and Cloudflare deploy (C-044); push keys and sending (C-066).
- [ ] iPhone installed-app Google sign-in checked once deployed (C-015).
- [ ] Free-tier limits re-checked on each provider's pricing page ([technology.md](../specs/technology.md)).
