// SET-001 end to end on the emulators (seeded owner and categories), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

async function openCategories(page: Page) {
  await page.goto('/owner/settings')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /Categories/ }).click()
  await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible()
}

/** What a customer (no sign-in) reads, in menu order. */
async function publicOrder(): Promise<string[]> {
  const res = await fetch(`${DOCS.replace(/\/documents$/, '/documents')}:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'categories' }],
        orderBy: [{ field: { fieldPath: 'order' } }],
      },
    }),
  })
  const rows = (await res.json()) as { document?: { fields: { name: { stringValue: string } } } }[]
  return rows.flatMap((r) => (r.document ? [r.document.fields.name.stringValue] : []))
}

test('AC-1: she adds, renames or reorders a category and customers see the new order immediately', async ({
  page,
}, info) => {
  test.slow()
  const name = `Nails ${info.project.name}`
  await openCategories(page)
  await page.getByLabel('New category').fill(name)
  await page.getByRole('button', { name: 'Add a category' }).click()
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible()
  await page.getByRole('button', { name: `Move ${name} up` }).click()
  await expect
    .poll(async () => {
      const order = await publicOrder()
      return order.indexOf(name) < order.indexOf('Bridal') && order.includes(name)
    })
    .toBe(true)
  // Tidy up so the other phone size starts from the seeded list.
  await page.getByRole('button', { name: `Delete ${name}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name, level: 2 })).toHaveCount(0)
})

test('AC-2: a category with services showing cannot be deleted until they are moved or hidden', async ({
  page,
}) => {
  await openCategories(page)
  await page.getByRole('button', { name: 'Delete Threading' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Threading still has 2 services showing. Move or hide them first.',
  )
  await expect(page.getByRole('heading', { name: 'Threading', level: 2 })).toBeVisible()
})
