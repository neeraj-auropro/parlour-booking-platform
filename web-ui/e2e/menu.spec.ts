// BKG-001 end to end on the emulators (seeded menu: Fruit facial ₹900 60 min, Eyebrow threading ₹60 15 min).
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

async function setPrice(id: string, price: number) {
  const res = await fetch(`${DOCS}/services/${id}?updateMask.fieldPaths=price`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { price: { integerValue: String(price) } } }),
  })
  expect(res.ok).toBe(true)
}

test('AC-1: Facial ₹800 60 min + Threading ₹50 15 min → ₹850 and 1 hr 15 min, and either can be removed', async ({
  page,
}) => {
  await setPrice('s5', 800)
  await setPrice('s1', 50)
  await page.goto('/menu')
  const bar = page.getByRole('region', { name: 'Your selection' })
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('button', { name: /^Eyebrow threading/ }).click()
  await expect(bar).toContainText('2 selected')
  await expect(bar).toContainText('₹850 · 1 hr 15 min')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await expect(bar).toContainText('₹50 · 15 min')
  await bar.getByRole('link', { name: 'Pick a time' }).click()
  await expect(page).toHaveURL(/\/book\/slots$/)
  // Back on the menu, the selection is still there.
  await page.goBack()
  await expect(page.getByRole('button', { name: /^Eyebrow threading/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('V-1: totals come from current service data, not values cached when the page loaded', async ({
  page,
}) => {
  await page.goto('/menu')
  const bar = page.getByRole('region', { name: 'Your selection' })
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await expect(bar).toContainText('₹900 · 1 hr')
  // The owner changes the price while the page is open: the total follows without a reload.
  await setPrice('s5', 950)
  await expect(bar).toContainText('₹950 · 1 hr')
})

// Back to the seeded prices for the other phone size, even if a test failed half way.
test.afterEach(async () => {
  await setPrice('s5', 900)
  await setPrice('s1', 60)
})
