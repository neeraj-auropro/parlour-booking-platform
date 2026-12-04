// FND-007: the rules test harness tests itself. Runs inside the emulators: npm run test:rules
import { afterEach, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

// Correct rules for a private document: the owner reads everything, a customer reads only theirs.
const PRIVATE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isOwner() {
      return request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'owner';
    }
    match /private/{id} {
      allow read: if isOwner() || (request.auth != null && resource.data.customerId == request.auth.uid);
    }
    match /users/{uid} {
      allow read: if false;
    }
  }
}`

// Deliberately wrong: any signed-in user (guest, another customer) can read a private document.
const WRONG_RULES = PRIVATE_RULES.replace(
  'allow read: if isOwner() || (request.auth != null && resource.data.customerId == request.auth.uid);',
  'allow read: if request.auth != null;',
)

// Rules that reveal what each identity's token says.
const TOKEN_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /probe/anonymous { allow read: if request.auth.token.firebase.sign_in_provider == 'anonymous'; }
    match /probe/google { allow read: if request.auth.token.firebase.sign_in_provider == 'google.com'; }
    match /self/{uid} { allow read: if request.auth.uid == uid; }
  }
}`

// Create allowed only for the customer creating their own document; any update allowed. Without a
// reset between identities, the customer's successful create would make later identities hit the
// (open) update rule and wrongly pass.
const CREATE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /private/{id} {
      allow create: if request.auth != null && request.resource.data.customerId == request.auth.uid;
      allow update: if true;
    }
  }
}`

const PRIVATE_TABLE = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'allowed',
  otherCustomer: 'denied',
  owner: 'allowed',
} as const

let h: Harness | undefined
afterEach(async () => {
  await h?.cleanup()
  h = undefined
})

async function withPrivateDoc(rules: string) {
  h = await rulesHarness('harness-private', { rules })
  await h.seed((db) => db.doc('private/p1').set({ customerId: 'customer', note: 'secret' }))
  return h
}

describe('rules harness', () => {
  it('AC-1: the harness checks one operation for every identity, one line each', async () => {
    const harness = await withPrivateDoc(PRIVATE_RULES)
    await harness.expect((db) => db.doc('private/p1').get(), PRIVATE_TABLE)
    await harness.allowed('owner', (db) => db.doc('private/p1').get())
    await harness.denied('otherCustomer', (db) => db.doc('private/p1').get())
  })

  it('AC-1: each identity has the documented token', async () => {
    h = await rulesHarness('harness-tokens', { rules: TOKEN_RULES })
    await h.expect((db) => db.doc('probe/anonymous').get(), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'allowed',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    await h.expect((db) => db.doc('probe/google').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'allowed',
      owner: 'denied',
    })
    await h.expect((db) => db.doc('self/customer').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('AC-1: a write allowed for one identity does not change what the next identity is checked against', async () => {
    h = await rulesHarness('harness-writes', { rules: CREATE_RULES })
    await h.expect((db) => db.doc('private/new').set({ customerId: 'customer' }), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('AC-1: reset forgets seeded data between tests', async () => {
    const harness = await withPrivateDoc(PRIVATE_RULES)
    await harness.reset()
    await harness.expect((db) => db.doc('private/p1').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied', // the document no longer exists, so it is not "hers"
      otherCustomer: 'denied',
      owner: 'allowed',
    })
  })

  it('V-1: a deliberately wrong rule fails the harness self-test, naming the identities', async () => {
    const harness = await withPrivateDoc(WRONG_RULES)
    const result = harness.expect((db) => db.doc('private/p1').get(), PRIVATE_TABLE)
    await expect(result).rejects.toThrow(/guest: expected denied, was allowed/)
    await expect(result).rejects.toThrow(/otherGuest: expected denied, was allowed/)
    await expect(result).rejects.toThrow(/otherCustomer: expected denied, was allowed/)
    await expect(result).rejects.not.toThrow(/customer: expected allowed/)
  })

  it('V-1: a rule that wrongly denies is reported as "expected allowed, was denied"', async () => {
    const tooStrict = PRIVATE_RULES.replace('isOwner() ||', 'false ||')
    const harness = await withPrivateDoc(tooStrict)
    await expect(harness.expect((db) => db.doc('private/p1').get(), PRIVATE_TABLE)).rejects.toThrow(
      /owner: expected allowed, was denied/,
    )
  })

  it('V-1: an error that is not a permission error is rethrown, never counted as denied', async () => {
    const harness = await withPrivateDoc(PRIVATE_RULES)
    const result = harness.expect(() => Promise.reject(new Error('emulator unreachable')), PRIVATE_TABLE)
    await expect(result).rejects.toThrow('emulator unreachable')
    await expect(result).rejects.not.toThrow(/Rules do not match/)
  })
})
