// CX-001: the home page reads settings/parlour signed out, with no app code beyond one REST call.
// Everyone may read it; only the owner may change what the home page shows.
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { settings } from '../../scripts/sample-data.mjs'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

const EVERYONE: Record<Identity, Outcome> = {
  signedOut: 'allowed',
  guest: 'allowed',
  otherGuest: 'allowed',
  customer: 'allowed',
  otherCustomer: 'allowed',
  owner: 'allowed',
}
const ONLY_OWNER: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
}

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('cx001-home')
  await h.seed((db) => db.doc('settings/parlour').set(settings))
})

afterAll(async () => {
  await h.cleanup()
})

describe('home page rules', () => {
  it("AC-1: everyone can read the parlour's home details; only the owner can change them", async () => {
    await h.expect((db) => db.doc('settings/parlour').get(), EVERYONE)
    for (const change of [
      { name: 'Someone else' },
      { tagline: 'Free everything' },
      { area: 'Elsewhere' },
      { whatsapp: '+91 99999 99999' },
    ])
      await h.expect((db) => db.doc('settings/parlour').update(change), ONLY_OWNER)
  })
})
