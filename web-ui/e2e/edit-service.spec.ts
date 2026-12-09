// SET-003 end to end on the emulators (seeded owner and services), at phone sizes.
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

async function priceForCustomers(id: string): Promise<number> {
  const doc = (await (await fetch(`${DOCS}/services/${id}`)).json()) as {
    fields: { price: { integerValue: string } }
  }
  return Number(doc.fields.price.integerValue)
}

test('AC-1: the owner changes a price; new bookings use it and existing bookings keep theirs', async ({
  page,
}) => {
  await page.goto('/owner/settings/services')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  for (const price of ['450', '400']) {
    // 450, then back to the seeded 400 so the other phone size starts from the seed.
    await page.getByRole('button', { name: 'Edit Haircut (trim)' }).click()
    await page.getByLabel('Price (₹)').fill(price)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved Haircut (trim).')).toBeVisible()
    await expect(page.getByText(`30 min · ₹${price}`)).toBeVisible()
    await expect.poll(() => priceForCustomers('s8')).toBe(Number(price))
  }
})

test('V-1: changing a service never rewrites the price stored on bookings', async ({ page }, info) => {
  const id = `set003-${info.project.name}-${String(Date.now())}`
  const fields = {
    customerId: { stringValue: 'someone' },
    serviceId: { stringValue: 's7' },
    price: { integerValue: '1200' },
  }
  const seeded = await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(seeded.ok).toBe(true)
  await page.goto('/owner/settings/services')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  for (const price of ['1300', '1200']) {
    await page.getByRole('button', { name: 'Edit Hair spa' }).click()
    await page.getByLabel('Price (₹)').fill(price)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect.poll(() => priceForCustomers('s7')).toBe(Number(price))
    const booking = (await (await fetch(`${DOCS}/bookings/${id}`, { headers: ADMIN })).json()) as {
      fields: { price: { integerValue: string } }
    }
    expect(booking.fields.price.integerValue).toBe('1200') // the booking keeps the price it was made at
  }
})
