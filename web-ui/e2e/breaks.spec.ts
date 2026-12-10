// SET-007 end to end on the emulators (seeded owner; seeded break 13:30–14:30), at phone sizes.
import { expect, test } from '@playwright/test'
import { startTimes, type Break, type WeekHours } from '../src/booking/slots'
import { DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const ALL_OPEN: WeekHours = {
  mon: { open: '10:00', close: '20:00' },
  tue: { open: '10:00', close: '20:00' },
  wed: { open: '10:00', close: '20:00' },
  thu: { open: '10:00', close: '20:00' },
  fri: { open: '10:00', close: '20:00' },
  sat: { open: '10:00', close: '20:00' },
  sun: { open: '10:00', close: '20:00' },
}

type Value = { stringValue?: string; mapValue?: { fields: Record<string, Value> } }

/** The breaks a customer (no sign-in) reads. */
async function publicBreaks(): Promise<Break[]> {
  const doc = (await (await fetch(`${DOCS}/settings/parlour`)).json()) as {
    fields: { breaks?: { arrayValue: { values?: Value[] } } }
  }
  return (doc.fields.breaks?.arrayValue.values ?? []).map((v) => ({
    start: v.mapValue?.fields.start.stringValue ?? '',
    end: v.mapValue?.fields.end.stringValue ?? '',
  }))
}

async function setBreak(page: import('@playwright/test').Page, start: string, end: string) {
  await page.getByRole('button', { name: 'Edit break' }).click()
  await page.getByLabel('Starts').fill(start)
  await page.getByLabel('Ends').fill(end)
  await page.getByRole('button', { name: 'Save break' }).click()
}

test('AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour; V-1: a 60-minute service starting 13:30 is not offered', async ({
  page,
}) => {
  test.slow()
  await page.goto('/owner/settings/hours')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Hours & days off', level: 1 })).toBeVisible()

  await setBreak(page, '14:00', '15:00')
  await expect(page.getByRole('region', { name: 'Daily break' }).getByText('14:00–15:00')).toBeVisible()
  await expect.poll(publicBreaks).toEqual([{ start: '14:00', end: '15:00' }])

  // What a customer's slots would be, from the data they read (C-026: BKG-002 uses startTimes).
  const breaks = await publicBreaks()
  const hourLong = startTimes('2026-12-15', ALL_OPEN, 30, 60, breaks)
  expect(hourLong).not.toContain('13:30') // V-1
  expect(hourLong.filter((t) => t > '13:00' && t < '15:00')).toEqual([]) // AC-1
  expect(hourLong).toContain('13:00')
  expect(hourLong).toContain('15:00')

  // Back to the seeded break for the other phone size.
  await setBreak(page, '13:30', '14:30')
  await expect.poll(publicBreaks).toEqual([{ start: '13:30', end: '14:30' }])
})
