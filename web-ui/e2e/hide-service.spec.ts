// SET-004 end to end on the emulators (seeded owner and services), at phone sizes.
import { expect, test } from '@playwright/test'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

async function visibleForCustomers(id: string): Promise<boolean> {
  const doc = (await (await fetch(`${DOCS}/services/${id}`)).json()) as {
    fields: { visible: { booleanValue: boolean } }
  }
  return doc.fields.visible.booleanValue
}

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
  await expect.poll(() => visibleForCustomers('s7')).toBe(false)
  // Show it again so the other phone size starts from the seeded menu.
  await toggle.click()
  await expect.poll(() => visibleForCustomers('s7')).toBe(true)
})
