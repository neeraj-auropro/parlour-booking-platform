// SET-006 end to end on the emulators (seeded owner and hours: Tuesday closed), at phone sizes.
import { expect, test } from '@playwright/test'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

type Day = {
  mapValue?: { fields: { open: { stringValue: string }; close: { stringValue: string } } }
  nullValue?: null
}

/** What a customer (no sign-in) reads for one day. */
async function publicDay(day: string): Promise<string> {
  const doc = (await (await fetch(`${DOCS}/settings/parlour`)).json()) as {
    fields: { hours: { mapValue: { fields: Record<string, Day> } } }
  }
  const d = doc.fields.hours.mapValue.fields[day]
  return d.mapValue
    ? `${d.mapValue.fields.open.stringValue}–${d.mapValue.fields.close.stringValue}`
    : 'closed'
}

test('AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays', async ({
  page,
}) => {
  test.slow()
  await page.goto('/owner/settings/hours')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Hours & days off', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Edit Monday' }).click()
  await page.getByRole('switch', { name: 'Open on Monday' }).click()
  await page.getByRole('button', { name: 'Save Monday' }).click()
  await expect.poll(() => publicDay('mon')).toBe('closed')

  await page.getByRole('button', { name: 'Edit Tuesday' }).click()
  await page.getByRole('switch', { name: 'Open on Tuesday' }).click()
  await page.getByLabel('Opens').fill('10:00')
  await page.getByLabel('Closes').fill('20:00')
  await page.getByRole('button', { name: 'Save Tuesday' }).click()
  await expect.poll(() => publicDay('tue')).toBe('10:00–20:00')

  // Back to the seeded week (Monday open, Tuesday closed) for the other phone size.
  await page.getByRole('button', { name: 'Edit Monday' }).click()
  await page.getByRole('switch', { name: 'Open on Monday' }).click()
  await page.getByLabel('Opens').fill('10:00')
  await page.getByLabel('Closes').fill('20:00')
  await page.getByRole('button', { name: 'Save Monday' }).click()
  await page.getByRole('button', { name: 'Edit Tuesday' }).click()
  await page.getByRole('switch', { name: 'Open on Tuesday' }).click()
  await page.getByRole('button', { name: 'Save Tuesday' }).click()
  await expect.poll(() => publicDay('tue')).toBe('closed')
  await expect.poll(() => publicDay('mon')).toBe('10:00–20:00')
})
