// ACC-004 end to end on the emulators, at phone sizes. The Auth emulator shows its own stand-in for
// the Google pop-up, so no real Google account is involved. Run: npm run test:e2e
import { expect, test } from '@playwright/test'

import { ADMIN, DOCS, googlePopup, someone, storedUser } from './support'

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
  await popup.waitForLoadState()
  // The existing account in the emulator's chooser. The window closes during the click, so dispatch it
  // rather than wait on a closing page (flaky in CI otherwise).
  await popup.getByText(who.email).dispatchEvent('click')
  await expect(page.getByText('This Google account is already set up.')).toBeVisible({ timeout: 15_000 })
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
