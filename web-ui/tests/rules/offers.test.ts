// CX-004: offers are { title, endsAt }. Everyone reads them; only the owner adds, edits and ends one, and the
// server's clock decides what counts as "still to come" (C-074).
import { serverTimestamp, Timestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

let h: Harness
const DAY = 86_400_000
const inDays = (n: number) => Timestamp.fromMillis(Date.now() + n * DAY)
const good = () => ({ title: 'Festive offer: 15% off facials', endsAt: inDays(3) })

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

beforeAll(async () => {
  h = await rulesHarness('cx004-offers')
  await h.seed(async (db) => {
    await db.doc('offers/running').set(good())
    await db.doc('offers/ended').set({ title: 'Diwali glow', endsAt: inDays(-2) })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('offers rules', () => {
  it('AC-1: everyone can read the offers, running and ended, to show them on the home page', async () => {
    await h.expect((db) => db.doc('offers/running').get(), EVERYONE)
    await h.expect(
      (db) => db.collection('offers').where('endsAt', '>', Timestamp.now()).orderBy('endsAt').get(),
      EVERYONE,
    )
  })

  it('V-1: the owner creates, edits and ends an offer; nobody else can', async () => {
    await h.expect((db) => db.doc('offers/new').set(good()), ONLY_OWNER)
    await h.expect(
      (db) => db.doc('offers/running').update({ title: 'Festive offer: 20% off facials' }),
      ONLY_OWNER,
    )
    await h.expect((db) => db.doc('offers/running').update({ endsAt: inDays(10) }), ONLY_OWNER)
    // End now: the end becomes the server's time. (h.expect resets the data to the seed afterwards, so the owner
    // adds the offer again here before ending it.)
    await h.allowed('owner', (db) => db.doc('offers/new').set(good()))
    await h.allowed('owner', (db) => db.doc('offers/new').update({ endsAt: serverTimestamp() }))
    await h.allowed('signedOut', async (db) => {
      const ended = (await db.doc('offers/new').get()).get('endsAt') as Timestamp
      expect(ended.toMillis()).toBeLessThanOrEqual(Date.now() + 5_000)
    })
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const)
      await h.denied(who, (db) => db.doc('offers/running').update({ endsAt: serverTimestamp() }))
    await h.denied('customer', (db) => db.doc('offers/running').delete())
    await h.allowed('owner', (db) => db.doc('offers/new').delete())
  })

  it('V-1: an offer is a title of 1–60 characters and an end time still to come, by the server clock', async () => {
    const bad: Record<string, unknown>[] = [
      { ...good(), title: '' },
      { ...good(), title: 'x'.repeat(61) },
      { ...good(), title: 42 },
      { ...good(), endsAt: '2027-01-01' },
      { ...good(), endsAt: inDays(-1) },
      // "now" is only for ending an offer, never for a new one
      { ...good(), endsAt: serverTimestamp() },
      { ...good(), percent: 15 },
      { title: 'No end' },
      { endsAt: inDays(3) },
    ]
    for (const doc of bad) await h.denied('owner', (db) => db.collection('offers').add(doc))
    await h.allowed('owner', (db) => db.doc('offers/edge').set({ ...good(), title: 'x'.repeat(60) }))
    // An edit can't move the end into the past, add fields, or empty the title.
    await h.denied('owner', (db) => db.doc('offers/edge').update({ endsAt: inDays(-1) }))
    await h.denied('owner', (db) => db.doc('offers/edge').update({ percent: 15 }))
    await h.denied('owner', (db) => db.doc('offers/edge').update({ title: '' }))
    // Ending an offer at the server's time changes only its end, never its title.
    await h.denied('owner', (db) =>
      db.doc('offers/edge').update({ title: 'Renamed', endsAt: serverTimestamp() }),
    )
    // An ended offer stays ended: no edits but a fresh end time still to come.
    await h.denied('owner', (db) => db.doc('offers/ended').update({ title: 'Diwali glow again' }))
    // End now only ends a running offer: ending an ended one again would move its end date.
    await h.denied('owner', (db) => db.doc('offers/ended').update({ endsAt: serverTimestamp() }))
  })
})
