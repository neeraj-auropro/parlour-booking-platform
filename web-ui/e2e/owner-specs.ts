// ADM-006 V-1: which e2e specs the `tablet` (768 px) and `laptop` (1280 px) projects run. One list for
// playwright.config.ts and tests/unit/wide-layout.test.ts. Customer specs stay phone-only (story V-1).

/** Owner specs that also run at tablet and laptop width (every spec that drives an owner screen). */
export const OWNER_SPECS: string[] = [
  'approve-reviews.spec.ts',
  'blocks.spec.ts',
  'booking-rules.spec.ts',
  'breaks.spec.ts',
  'categories.spec.ts',
  'confirm-booking.spec.ts',
  'customer-history.spec.ts',
  'customer-list.spec.ts',
  'decline-booking.spec.ts',
  'earnings-summary.spec.ts',
  'edit-service.spec.ts',
  'hide-service.spec.ts',
  'hours.spec.ts',
  'mark-done.spec.ts',
  'notification-bell.spec.ts',
  'owner-calendar.spec.ts',
  'owner-sign-in.spec.ts',
  'owner-sign-out.spec.ts',
  'owner-today.spec.ts',
  'packages.spec.ts',
  'pending-requests.spec.ts',
  'request-rules.spec.ts',
  'reschedule.spec.ts',
  'services.spec.ts',
  'set-capacity.spec.ts',
  'suggest-time.spec.ts',
  'whatsapp-buttons.spec.ts',
]

/** Specs that open an owner screen but stay phone-only, each with the reason (C-092). */
export const PHONE_ONLY: Record<string, string> = {
  'evidence.spec.ts': 'writes the phone screenshots for PR evidence; its wide shots set their own viewport',
  'dialog-scroll.spec.ts':
    'proves a dialog taller than a short phone screen scrolls; on a laptop the dialog fits',
  'service-menu.spec.ts': 'a customer menu spec; its owner steps only set up the services the customer sees',
  'offers.spec.ts': 'a customer home spec; its owner steps only create the offers the customer sees',
}

/** Specs that only make sense on wide screens (never run on the phones). */
export const WIDE_ONLY: string[] = ['owner-wide.spec.ts', 'customer-wide.spec.ts']

/** Other specs that also run at tablet and laptop width (and on the phones): LNG-001 V-6's language layout. */
export const ALSO_WIDE: string[] = ['language-layout.spec.ts']
