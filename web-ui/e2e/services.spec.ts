// SET-002 end to end on the emulators (seeded owner, categories and services), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

async function openServices(page: Page) {
  await page.goto('/owner/settings')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /Services/ }).click()
  await expect(page.getByRole('heading', { name: 'Services', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Add a service' }).click()
}

/** Service names a customer (no sign-in) can read in a category. */
async function publicServices(categoryId: string): Promise<string[]> {
  const res = await fetch(`${DOCS}:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'services' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'categoryId' },
            op: 'EQUAL',
            value: { stringValue: categoryId },
          },
        },
      },
    }),
  })
  const rows = (await res.json()) as { document?: { fields: { name: { stringValue: string } } } }[]
  return rows.flatMap((r) => (r.document ? [r.document.fields.name.stringValue] : []))
}

test('AC-1: she saves a service with name, category, price and duration and it appears in the menu', async ({
  page,
}, info) => {
  test.slow()
  const name = `Bridal trial ${info.project.name} ${String(Date.now())}`
  await openServices(page)
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Category').selectOption({ label: 'Bridal' })
  await page.getByLabel('Price (₹)').fill('2500')
  await page.getByLabel('Duration (minutes)').fill('90')
  await page.getByRole('button', { name: 'Save service' }).click()
  await expect(page.getByText(`Added ${name}.`)).toBeVisible()
  await expect(page.getByRole('list', { name: 'Bridal' }).getByText(name)).toBeVisible()
  await expect.poll(() => publicServices('bridal')).toContain(name)
})

test('AC-2: a missing price or duration is named and nothing is saved', async ({ page }) => {
  await openServices(page)
  await page.getByLabel('Name').fill('No price')
  await page.getByLabel('Category').selectOption({ label: 'Facial' })
  await page.getByRole('button', { name: 'Save service' }).click()
  await expect(page.getByText('Enter the price in rupees.')).toBeVisible()
  await expect(page.getByText('Enter the duration in minutes.')).toBeVisible()
  expect(await publicServices('facial')).not.toContain('No price')
})

test('V-1: price and duration must be whole numbers above zero, and duration a multiple of the slot step', async ({
  page,
}) => {
  await openServices(page)
  await page.getByLabel('Name').fill('Odd length')
  await page.getByLabel('Category').selectOption({ label: 'Facial' })
  await page.getByLabel('Price (₹)').fill('0')
  await page.getByLabel('Duration (minutes)').fill('20')
  await page.getByRole('button', { name: 'Save service' }).click()
  await expect(page.getByText('The price must be a whole number of rupees above 0.')).toBeVisible()
  await expect(page.getByText('Durations go in steps of 15 minutes (15, 30, 45…).')).toBeVisible()
  expect(await publicServices('facial')).not.toContain('Odd length')
})
