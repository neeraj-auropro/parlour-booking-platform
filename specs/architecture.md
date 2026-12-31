# Architecture

```
 Customer / Owner phone (installable web app, React)
        │  Firebase Auth (Google + email/password)
        │  Firestore (realtime listeners)
        ▼
 Firestore ◄──── security rules = the access model
        ▲
        │  authenticated HTTPS (Firebase ID token)
 Cloudflare Worker (free) ── sends push via FCM, runs cron: expiry, reminders, morning summary
```

## Principles

1. **Security rules are the access model.** The UI hiding a button is never the control. Every
   collection has rules and emulator tests for signed-out, guest, customer and owner identities.
2. **One transaction per booking write.** Slot check + booking write + slot hold happen in a
   Firestore transaction, so double booking is impossible rather than unlikely.
3. **Public data has no personal fields.** Availability is a separate `slots` collection holding
   only counts per time.
4. **Server time decides.** Expiry, cutoffs and "today" use server timestamps in Asia/Kolkata.
5. **The in-app bell is the dependable channel.** Push and WhatsApp are extras.

## Data model (first pass)

| Collection | Holds | Who reads | Who writes |
|---|---|---|---|
| `settings/parlour` | name, hours, breaks, rules, capacity | everyone | owner |
| `categories`, `services`, `packages`, `offers` | menu | everyone | owner |
| `blocks` | closed dates/times + public reason | everyone | owner |
| `slots/{date}` | held count per start time | everyone | transaction only |
| `bookings` | customer, services, price snapshot, time, status, history | that customer, owner | customer (create/cancel), owner (decide) |
| `customers` | name, phone, language (LNG-001: `'en'` or `'te'`, set by her; absent until she picks one), visit stats | that customer, owner | that customer, owner |
| `customerNotes` | private owner notes | owner | owner |
| `notifications/{uid}/items` | bell items | that user | system |
| `reviews` | rating, comment, approved flag | approved: everyone | customer (own booking), owner (approve) |
| `users/{uid}` | role, push tokens, owner's language (LNG-003) | that user | that user (not role) |
