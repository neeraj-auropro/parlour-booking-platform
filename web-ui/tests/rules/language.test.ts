// LNG-001: a customer's language choice is saved on her own record (customers/{uid}.language), so it follows her
// to another phone. Only 'en' or 'te', only by her. Runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const now = () => ({ updatedAt: serverTimestamp() })
const own = (uid: string) => `customers/${uid}`

beforeAll(async () => {
  h = await rulesHarness('lng001-language')
})
beforeEach(async () => {
  await h.reset()
  await h.seed(async (db) => {
    await db.doc(own(UID.guest)).set({ name: 'Sneha', phone: '9876543210', guest: true })
    // a guest who linked Google keeps her uid, and her record may still say guest: true
    await db.doc(own(UID.customer)).set({ name: 'Priya', phone: '9876543211', guest: true })
  })
})
afterAll(async () => {
  await h.cleanup()
})

const setLanguage = (uid: string, language: unknown) => (db: Db) => db.doc(own(uid)).update({ language })

describe('language rules (LNG-001)', () => {
  it('AC-4: a guest and a Google customer each save their own language, even a linked record that says guest', async () => {
    await h.allowed('guest', setLanguage(UID.guest, 'te'))
    await h.allowed('customer', setLanguage(UID.customer, 'te'))
    await h.allowed('customer', setLanguage(UID.customer, 'en'))
  })

  it('AC-4: the language can be part of creating the record and of updating her details', async () => {
    await h.allowed('otherGuest', (db) =>
      db
        .doc(own(UID.otherGuest))
        .set({ name: 'Anu', phone: '9123456780', guest: true, language: 'te', ...now() }),
    )
    await h.allowed('guest', (db) =>
      db
        .doc(own(UID.guest))
        .set(
          { name: 'Sneha R', phone: '9876543210', guest: true, language: 'en', ...now() },
          { merge: true },
        ),
    )
  })

  it("V-3: only 'en' or 'te'", async () => {
    for (const bad of ['hi', 'EN', 'Telugu', '', 1, null, ['te']])
      await h.denied('guest', setLanguage(UID.guest, bad))
    await h.denied('otherGuest', (db) =>
      db
        .doc(own(UID.otherGuest))
        .set({ name: 'Anu', phone: '9123456780', guest: true, language: 'hi', ...now() }),
    )
  })

  it('V-3: only she can write it; not another customer, a guest on another uid, a signed-out visitor or the owner', async () => {
    await h.expect(setLanguage(UID.guest, 'te'), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('V-3: a language-only update cannot carry anything else, and name/phone rules still apply beside it', async () => {
    await h.denied('customer', (db) => db.doc(own(UID.customer)).update({ language: 'te', name: 'Someone' }))
    await h.denied('customer', (db) => db.doc(own(UID.customer)).update({ language: 'te', visits: 99 }))
    await h.denied('guest', (db) =>
      db
        .doc(own(UID.guest))
        .set({ name: 'Sneha', phone: '98765', guest: true, language: 'te', ...now() }, { merge: true }),
    )
  })
})
