// ADM-006 V-1: which e2e specs the `tablet` (768 px) and `laptop` (1280 px) projects run. One list for
// playwright.config.ts and tests/unit/wide-layout.test.ts. Filled in with the implementation.

/** Owner specs that also run at tablet and laptop width. */
export const OWNER_SPECS: string[] = []

/** Specs that open an owner screen but stay phone-only, each with the reason. */
export const PHONE_ONLY: Record<string, string> = {}

/** Specs that only make sense on wide screens (never run on the phones). */
export const WIDE_ONLY: string[] = ['owner-wide.spec.ts', 'customer-wide.spec.ts']
