// CX-002 end to end on the emulators, at phone sizes: the menu groups services by category with price, duration,
// the owner's short description and Add to booking on each; the owner sets that description in her Services screen.
import { expect, test, type Page } from '@playwright/test'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
// Seeded (scripts/sample-data.mjs): Fruit facial ₹900 60 min with a description; Upper lip ₹40 15 min without one.
const FRUIT = 'Fresh fruit cleanse and massage for a natural glow.'

// The owner's save is sent without waiting (it works offline), so wait until the server has it before leaving the
// page: navigating at once can drop the write still in flight.
async function storedDescription(id: string): Promise<string | null> {
  const doc = (await (await fetch(`${DOCS}/services/${id}`)).json()) as {
    fields: { description?: { stringValue: string } }
  }
  return doc.fields.description?.stringValue ?? null
}

const service = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name.replace(/[()]/g, '\\$&')}`) })

test('AC-1: services are grouped by category with price, duration and description, and Add to booking on each', async ({
  page,
}) => {
  await page.goto('/menu')
  for (const category of ['Threading', 'Waxing', 'Facial', 'Hair'])
    await expect(page.getByRole('region', { name: category })).toBeVisible()
  const facial = page.getByRole('region', { name: 'Facial' })
  const fruit = facial.getByRole('button', { name: /^Fruit facial/ })
  await expect(fruit).toContainText('1 hr')
  await expect(fruit).toContainText('₹900')
  await expect(fruit).toContainText(FRUIT)
  await expect(fruit).toContainText('Add to booking')
  await expect(
    page.getByRole('region', { name: 'Threading' }).getByRole('button', { name: /^Upper lip/ }),
  ).toContainText('15 min')
  // Add to booking on every service in every category group.
  const rows = page.locator('section[aria-labelledby^="cat-"] button')
  const count = await rows.count()
  expect(count).toBeGreaterThanOrEqual(8)
  for (let i = 0; i < count; i++) await expect(rows.nth(i)).toContainText('Add to booking')

  await fruit.click()
  await expect(fruit).toHaveAttribute('aria-pressed', 'true')
  await expect(fruit).toContainText('Added ✓')
  await expect(page.getByRole('region', { name: 'Your selection' })).toContainText('1 selected')
})

test('V-1: the owner adds and removes a short description; the menu shows it, and no empty line without one', async ({
  page,
}, info) => {
  // Each phone edits its own seeded service (no description in the seed) and removes the text again at the end.
  const [id, name] =
    info.project.name === 'iphone' ? ['s3', 'Full arms (honey wax)'] : ['s4', 'Full legs (honey wax)']
  const text = `Smooth skin for weeks (${info.project.name}).`
  await page.goto('/owner/settings/services')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await page.getByRole('button', { name: `Edit ${name}` }).click()
  const field = page.getByLabel('Description (optional)')
  await field.fill('x'.repeat(121))
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Keep it to 120 characters or fewer.')).toBeVisible()
  await field.fill(text)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText(`Saved ${name}.`)).toBeVisible()
  await expect.poll(() => storedDescription(id)).toBe(text)

  await page.goto('/menu')
  await expect(service(page, name)).toContainText(text)
  await expect(service(page, 'Upper lip').getByTestId('service-description')).toHaveCount(0)

  await page.goto('/owner/settings/services')
  await page.getByRole('button', { name: `Edit ${name}` }).click()
  await page.getByLabel('Description (optional)').fill('')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText(`Saved ${name}.`)).toBeVisible()
  await expect.poll(() => storedDescription(id)).toBeNull()
  await page.goto('/menu')
  await expect(service(page, name)).toBeVisible()
  await expect(service(page, name).getByTestId('service-description')).toHaveCount(0)
})
