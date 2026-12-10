// SET-008 end to end on the emulators (seeded owner), at phone sizes. Dates are a few weeks ahead of today.
import { expect, test, type Page } from '@playwright/test'
import { dayClosure, openTimes, shortDate, type Block } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const ahead = (days: number) => parlourDate(new Date(Date.now() + days * 86_400_000))

type Value = { stringValue?: string; nullValue?: null }
type Listed = { documents?: { name: string; fields: Record<string, Value> }[] }

/** The blocks a customer (no sign-in) reads. */
async function publicBlocks(): Promise<Block[]> {
  const list = (await (await fetch(`${DOCS}/blocks`)).json()) as Listed
  return (list.documents ?? []).map(({ name, fields }) => ({
    id: name.split('/').pop() ?? '',
    from: fields.from.stringValue ?? '',
    to: fields.to.stringValue ?? '',
    start: fields.start.stringValue ?? null,
    end: fields.end.stringValue ?? null,
    reason: fields.reason.stringValue ?? '',
  }))
}

async function signIn(page: Page) {
  await page.goto('/owner/settings/days-off')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Days off', level: 1 })).toBeVisible()
}

async function adminSet(path: string, fields: object) {
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}

test('AC-1: a blocked date shows as closed with the reason the owner chose to show', async ({ page }) => {
  test.slow()
  const day = ahead(20)
  await signIn(page)
  await page.getByRole('button', { name: 'Block dates' }).click()
  await page.getByLabel('From', { exact: true }).fill(day)
  await page.getByLabel('To', { exact: true }).fill(day)
  await page.getByLabel('Reason customers see').fill('Family wedding')
  await page.getByRole('button', { name: 'Save block' }).click()
  await expect(page.getByRole('status')).toHaveText(`Blocked ${shortDate(day)} · whole day.`)
  await expect(page.getByText('Customers see: Family wedding')).toBeVisible()

  // What a customer reads for that date: closed, with the reason, and no times offered (C-032).
  await expect.poll(async () => dayClosure(day, await publicBlocks())).toEqual({ reason: 'Family wedding' })
  expect(openTimes(day, ['10:00', '15:00'], 30, await publicBlocks())).toEqual([])
  expect(dayClosure(ahead(21), await publicBlocks())).toBeNull()
})

test('AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect', async ({
  page,
}) => {
  test.slow()
  const day = ahead(25)
  await adminSet('customers/e2e-blocked', { name: { stringValue: 'Meena' } })
  await adminSet('bookings/e2e-blocked', {
    customerId: { stringValue: 'e2e-blocked' },
    date: { stringValue: day },
    start: { stringValue: '11:00' },
    minutes: { integerValue: '60' },
    status: { stringValue: 'confirmed' },
    services: {
      arrayValue: { values: [{ mapValue: { fields: { name: { stringValue: 'Gold facial' } } } }] },
    },
  })
  await signIn(page)
  await page.getByRole('button', { name: 'Block dates' }).click()
  await page.getByLabel('From', { exact: true }).fill(day)
  await page.getByLabel('To', { exact: true }).fill(day)
  await page.getByRole('switch', { name: 'Whole day' }).click()
  await page.getByLabel('Starts').fill('11:30')
  await page.getByLabel('Ends').fill('12:30')
  await page.getByRole('button', { name: 'Save block' }).click()

  const warning = page.getByRole('alert')
  await expect(warning).toContainText('1 confirmed booking is inside this block.')
  await expect(warning).toContainText(`Meena · ${shortDate(day)}, 11:00–12:00 · Gold facial`)
  await expect(page.getByRole('button', { name: 'Block anyway' })).toBeFocused()
  // Nothing takes effect until she chooses.
  expect(await publicBlocks()).toEqual([])
  await page.getByRole('button', { name: 'Go back' }).click()
  expect(await publicBlocks()).toEqual([])

  await page.getByRole('button', { name: 'Save block' }).click()
  await page.getByRole('button', { name: 'Block anyway' }).click()
  await expect(
    page.getByRole('list', { name: 'Days off' }).getByText(`${shortDate(day)} · 11:30–12:30`),
  ).toBeVisible()
  await expect
    .poll(async () => (await publicBlocks()).map((b) => [b.from, b.start, b.end]))
    .toEqual([[day, '11:30', '12:30']])
})

// Clean up for the other phone size, even if a test failed half way.
test.afterEach(async () => {
  const docs = [
    ...(await publicBlocks()).map((b) => `blocks/${b.id}`),
    'bookings/e2e-blocked',
    'customers/e2e-blocked',
  ]
  for (const path of docs) {
    const res = await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    expect(res.ok).toBe(true)
  }
})
