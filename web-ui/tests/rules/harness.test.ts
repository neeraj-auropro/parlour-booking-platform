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

const PRIVATE_TABLE = {
  signedOut: 'denied',
  guest: 'denied',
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
  it('AC-1: the harness checks one operation for all five identities, one line each', async () => {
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
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    await h.expect((db) => db.doc('probe/google').get(), {
      signedOut: 'denied',
      guest: 'denied',
      customer: 'allowed',
      otherCustomer: 'allowed',
      owner: 'denied',
    })
    await h.expect((db) => db.doc('self/customer').get(), {
      signedOut: 'denied',
      guest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('V-1: a deliberately wrong rule fails the harness self-test, naming the identities', async () => {
    const harness = await withPrivateDoc(WRONG_RULES)
    const result = harness.expect((db) => db.doc('private/p1').get(), PRIVATE_TABLE)
    await expect(result).rejects.toThrow(/guest: expected denied, was allowed/)
    await expect(result).rejects.toThrow(/otherCustomer: expected denied, was allowed/)
    await expect(result).rejects.not.toThrow(/customer: expected allowed/)
  })
})
