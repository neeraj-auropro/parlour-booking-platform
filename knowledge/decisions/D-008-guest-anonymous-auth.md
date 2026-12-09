# D-008: A guest is an anonymous Firebase sign-in

**Date**: 2026-12-04 · **Status**: Accepted (technical, under D-007) · **Raised by**: FND-007 review

ACC-003 lets a visitor book with only a name and phone number, and ACC-003 V-1 / ACC-007 require
that a guest can later see only her own bookings, never another guest's. Security rules can only
tell people apart by `request.auth.uid`, so a guest needs an identity without creating an account.

**Decision:** when a visitor starts booking without signing in, the app signs her in with
**Firebase Anonymous Authentication** (free on Spark, no SMS, nothing for her to do). Her bookings
carry that uid; rules let her read only bookings with her uid. The name and phone number are booking
details, not a login. If she later signs in with Google, ACC-004 links the earlier guest bookings
(by confirmed phone number, ACC-004 AC-2).

Why not phone OTP: SMS costs money and breaks D-001. Why not "no identity": rules could not keep
guests apart (ACC-003 V-1).

Consequences: the FND-007 harness models `guest` and `otherGuest` as anonymous sign-ins
(`sign_in_provider: 'anonymous'`). Anonymous sign-in must be enabled in the real Firebase project
when it is created (C-009). An anonymous session is per browser: clearing site data loses access to
guest bookings on that phone (the WhatsApp/booking-status link remains — CX-009).

**Amended 2026-12-09 (C-012, the person's choice):** linking happens only on the same phone — Google sign-in
upgrades the guest session there (same uid). Bookings are never linked by phone number alone.
