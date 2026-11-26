# D-001: Free stack — Firebase Spark + Cloudflare Workers

**Date**: 2026-11-26 · **Status**: Accepted

**Context**: The platform must cost ₹0 and need no credit card.
**Decision**: Firebase Spark (Auth, Firestore, Hosting, FCM) for the app; Cloudflare Workers free
plan for anything needing a secret or a schedule (push sending, expiry, reminders), because Cloud
Functions requires the paid Blaze plan.
**Consequences**: Worker must verify Firebase ID tokens itself. Re-check limits before launch.
