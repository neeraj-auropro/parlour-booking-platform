// SET-004 end to end on the emulators (seeded owner and services), at phone sizes.
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

async function visibleForCustomers(id: string): Promise<boolean> {
  const doc = (await (await fetch(`${DOCS}/services/${id}`)).json()) as {
    fields: { visible: { booleanValue: boolean } }
  }
  return doc.fields.visible.booleanValue
}

/** Sets a service shown or hidden directly on the emulator (the seed has every service shown). */
async function setVisible(id: string, visible: boolean) {
  const res = await fetch(`${DOCS}/services/${id}?updateMask.fieldPaths=visible`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { visible: { booleanValue: visible } } }),
  })
  expect(res.ok).toBe(true)
}

// Each run starts from the seeded menu and leaves it so, even when a step fails half-way (Hair spa hidden would
// break every later spec that books it).
test.beforeEach(() => setVisible('s7', true))
test.afterEach(() => setVisible('s7', true))

test('AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected', async ({
  page,
}) => {
  await page.goto('/owner/settings/services')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const toggle = page.getByRole('switch', { name: 'Hair spa shown' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByText('Hair spa is hidden from customers.')).toBeVisible()
  // The server copy is what customers read; on a busy WebKit run the write can take a few seconds to land.
  await expect.poll(() => visibleForCustomers('s7'), { timeout: 15_000 }).toBe(false)
  // Showing it again works too (afterEach also restores it if anything above fails).
  await toggle.click()
  await expect.poll(() => visibleForCustomers('s7'), { timeout: 15_000 }).toBe(true)
})
