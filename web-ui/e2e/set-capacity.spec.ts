// BKG-014 end to end on the emulators (seeded owner and menu), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
// 3 or 4 days ahead, never a Tuesday (the seeded weekly day off).
const DAY =
  [3, 4]
    .map((n) => parlourDate(new Date(Date.now() + n * 86_400_000)))
    .find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 2) ?? ''
const FOUR = timeLabel('16:00')

async function setCapacity(page: Page, n: number) {
  await page.getByRole('button', { name: 'Change customers at the same time' }).click()
  await page.getByLabel('Customers at once').fill(String(n))
  await page.getByRole('button', { name: 'Save customers at the same time' }).click()
  await expect(
    page.getByRole('heading', { name: 'Customers at the same time' }).locator('..').locator('..'),
  ).toContainText(n === 1 ? 'One at a time' : `Up to ${String(n)} at once`)
}

async function fourPm(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  return page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: new RegExp(`^${FOUR}( full)?$`) })
}

test.beforeEach(async () => {
  // Someone's request holds 4:00–5:00 PM.
  await fetch(`${DOCS}/slots/${DAY}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        holds: {
          mapValue: {
            fields: {
              held1: {
                mapValue: { fields: { start: { stringValue: '16:00' }, minutes: { integerValue: '60' } } },
              },
            },
          },
        },
      },
    }),
  })
})
test.afterEach(async () => {
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/settings/parlour?updateMask.fieldPaths=capacity`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields: { capacity: { integerValue: '1' } } }),
  })
})

test('AC-2: with capacity 2, one booking at 16:00 leaves room for one more customer', async ({
  page,
  browser,
}) => {
  test.slow()
  await page.goto('/owner/settings/rules')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await setCapacity(page, 2)
  await page.screenshot({
    path: `test-results/evidence/BKG-014-owner-${test.info().project.name}.png`,
    fullPage: true,
  })
  const visitor = await browser.newContext({ ...test.info().project.use })
  try {
    const time = await fourPm(await visitor.newPage())
    await expect(time).toHaveAccessibleName(FOUR)
    await expect(time).toBeEnabled()
    // AC-1 and V-1: back to one at a time, 4:00 PM is full again — and the request holding it is untouched.
    await setCapacity(page, 1)
    await expect(time).toHaveAccessibleName(`${FOUR} full`)
    const day = (await (await fetch(`${DOCS}/slots/${DAY}`)).json()) as {
      fields: { holds: { mapValue: { fields: Record<string, unknown> } } }
    }
    expect(Object.keys(day.fields.holds.mapValue.fields)).toEqual(['held1'])
  } finally {
    await visitor.close()
  }
})
