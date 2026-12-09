// ACC-004 end to end on the emulators, at phone sizes. The Auth emulator shows its own stand-in for
// the Google pop-up, so no real Google account is involved. Run: npm run test:e2e
import { expect, test, type Page } from '@playwright/test'

const STORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const PROJECT = process.env.VITE_FIREBASE_PROJECT_ID ?? 'demo-parlour'
const DOCS = `http://${STORE}/v1/projects/${PROJECT}/databases/(default)/documents`
const ADMIN = { 'content-type': 'application/json', authorization: 'Bearer owner' } // emulator-only

/** Clicks the Google button and completes the emulator's pop-up as a new Google account. */
async function googlePopup(page: Page, button: string, who: { email: string; name: string }) {
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: button }).click()
  const popup = await popupOpened
  await popup.waitForLoadState()
  await popup.getByText('Add new account').click()
  await popup.getByLabel('Email').fill(who.email)
  await popup.getByLabel('Display name').fill(who.name)
  await popup.getByRole('button', { name: /Sign in with Google/ }).click()
}

/** The signed-in user as the Firebase SDK stored it on this phone (IndexedDB). */
type Stored = { uid: string; isAnonymous: boolean; token: string } | null
// Runs in the browser; written as a string because the e2e TypeScript setup has no DOM types.
const READ_STORED_USER = `new Promise((resolve, reject) => {
  const open = indexedDB.open('firebaseLocalStorageDb')
  open.onerror = () => reject(new Error('no auth store'))
  open.onsuccess = () => {
    const req = open.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll()
    req.onsuccess = () => {
      const u = req.result.map((r) => r.value).find((v) => v && v.uid)
      resolve(u ? { uid: u.uid, isAnonymous: u.isAnonymous, token: u.stsTokenManager.accessToken } : null)
    }
  }
})`
const storedUser = (page: Page) => page.evaluate<Stored>(READ_STORED_USER)

const someone = (tag: string) => ({ email: `${tag}-${String(Date.now())}@gmail.test`, name: 'Priya Sharma' })

test('AC-1: Continue with Google signs her in and her name is filled in from her profile', async ({
  page,
}, info) => {
  await page.goto('/me')
  await expect(page.getByRole('heading', { name: 'Rebook in two taps' })).toBeVisible()
  await googlePopup(page, 'Continue with Google', someone(`me-${info.project.name}`))
  await expect(page.getByText('Signed in as Priya Sharma')).toBeVisible()

  await page.goto('/book/details')
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
  // Already signed in with Google: the button is gone; on a fresh visit it fills the name.
  await expect(page.getByRole('button', { name: 'Or sign in with Google' })).toHaveCount(0)
})

test('AC-1: on Your details, Google sign-in fills her name', async ({ page }, info) => {
  await page.goto('/book/details')
  await googlePopup(page, 'Or sign in with Google', someone(`details-${info.project.name}`))
  await expect(page.getByLabel('Name')).toHaveValue('Priya Sharma')
})

test('AC-2: a guest who signs in on the same phone and confirms her number keeps her earlier guest bookings', async ({
  page,
}, info) => {
  // 1. Book as a guest (ACC-003): anonymous session + customers/{uid}.
  await page.goto('/book/details')
  await page.getByLabel('Name').fill('Priya')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('heading', { name: 'Review & request' })).toBeVisible()
  const guest = await storedUser(page)
  expect(guest?.isAnonymous).toBe(true)
  const uid = guest?.uid ?? ''
  // An earlier guest booking of hers (the booking flow itself is BKG-003).
  const bookingId = `acc004-${info.project.name}-${String(Date.now())}`
  const seeded = await fetch(`${DOCS}/bookings/${bookingId}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: { customerId: { stringValue: uid }, status: { stringValue: 'requested' } },
    }),
  })
  expect(seeded.ok).toBe(true)

  // 2. Sign in with Google on the same phone and confirm the number.
  await page.goto('/me')
  await googlePopup(page, 'Continue with Google', someone(`guest-${info.project.name}`))
  await expect(page.getByText('Is 98765 43210 your WhatsApp number?')).toBeVisible()
  await expect(page.getByText('Signed in as Priya Sharma')).toBeVisible() // her Google name, after linking
  await page.getByRole('button', { name: 'Yes, it’s mine' }).click()
  await expect(page.getByText('Your earlier bookings are in your account.')).toBeVisible()

  // 3. Same account, now a Google one — and the rules let her read her earlier guest booking.
  const after = await storedUser(page)
  expect(after?.uid).toBe(uid)
  expect(after?.isAnonymous).toBe(false)
  const read = await fetch(`${DOCS}/bookings/${bookingId}`, {
    headers: { authorization: `Bearer ${after?.token ?? ''}` },
  })
  expect(read.status).toBe(200)
  const customer = (await (await fetch(`${DOCS}/customers/${uid}`, { headers: ADMIN })).json()) as {
    fields: { guest: { booleanValue: boolean } }
  }
  expect(customer.fields.guest.booleanValue).toBe(false)
})

test('AC-2: a Google account that already exists is not switched to silently — she is warned and can stay a guest', async ({
  browser,
}, info) => {
  const who = someone(`existing-${info.project.name}`)
  // The account is first set up somewhere else (another phone).
  const elsewhere = await (await browser.newContext()).newPage()
  await elsewhere.goto('/me')
  await googlePopup(elsewhere, 'Continue with Google', who)
  await expect(elsewhere.getByText('Signed in as Priya Sharma')).toBeVisible()

  // On this phone she books as a guest, then tries the same Google account.
  const page = await (await browser.newContext()).newPage()
  await page.goto('/book/details')
  await page.getByLabel('Name').fill('Priya')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByRole('heading', { name: 'Review & request' })).toBeVisible()
  const guest = await storedUser(page)
  await page.goto('/me')
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  const popup = await popupOpened
  await popup.getByText(who.email).click() // the existing account in the emulator's chooser
  await expect(page.getByText('This Google account is already set up.')).toBeVisible()
  await page.getByRole('button', { name: 'Stay as guest' }).click()
  expect((await storedUser(page))?.uid).toBe(guest?.uid) // still the same guest session
  await expect(page.getByRole('heading', { name: 'Rebook in two taps' })).toBeVisible()
})

test('V-1: closing the Google pop-up returns to the same step without losing what she entered', async ({
  page,
}) => {
  test.slow() // Firebase notices a closed pop-up only after a delay (several seconds on WebKit)
  await page.goto('/book/details')
  await page.getByLabel('Name').fill('Sneha')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByLabel('Note for the parlour (optional)').fill('sensitive skin')
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Or sign in with Google' }).click()
  const popup = await popupOpened
  await popup.close()
  await expect(page.getByRole('status')).toHaveText('Sign-in was cancelled.', { timeout: 20_000 })
  await expect(page).toHaveURL(/\/book\/details$/)
  await expect(page.getByLabel('Name')).toHaveValue('Sneha')
  await expect(page.getByLabel('Phone (WhatsApp)')).toHaveValue('98765 43210')
  await expect(page.getByLabel('Note for the parlour (optional)')).toHaveValue('sensitive skin')
})
