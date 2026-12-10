// SET-011 end to end on the emulators (seeded owner; seeded expiry 4 hours, cut-off 3 hours), phone sizes.
import { expect, test, type Page } from '@playwright/test'
import {
  canCancel,
  requestExpiresAt,
  rulesForCustomers,
  type RequestRules,
} from '../src/booking/requestRules'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

/** The rules a customer (no sign-in) reads. */
async function publicRules(): Promise<RequestRules> {
  const doc = (await (await fetch(`${DOCS}/settings/parlour`)).json()) as {
    fields: { rules: { mapValue: { fields: Record<string, { integerValue: string }> } } }
  }
  const f = doc.fields.rules.mapValue.fields
  return {
    windowDays: Number(f.windowDays.integerValue),
    minNoticeHours: Number(f.minNoticeHours.integerValue),
    requestExpiryHours: Number(f.requestExpiryHours.integerValue),
    cancelCutoffHours: Number(f.cancelCutoffHours.integerValue),
  }
}

async function change(page: Page, title: string, label: string, value: string) {
  await page.getByRole('button', { name: `Change ${title}` }).click()
  await page.getByLabel(label).fill(value)
  await page.getByRole('button', { name: `Save ${title}` }).click()
}

test('AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking', async ({
  page,
}) => {
  test.slow()
  await page.goto('/owner/settings/rules')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Booking rules', level: 1 })).toBeVisible()

  await change(page, 'answer requests within', 'Hours to answer', '3')
  await expect(page.getByText('3 hours, then auto-decline', { exact: true })).toBeVisible()
  await change(page, 'customers can cancel until', 'Hours before', '4')
  await expect(page.getByText('4 hours before', { exact: true })).toBeVisible()
  await expect
    .poll(async () => {
      const r = await publicRules()
      return [r.requestExpiryHours, r.cancelCutoffHours]
    })
    .toEqual([3, 4])

  // What requests, cancellations and customers would get from the data they read (C-031).
  const rules = await publicRules()
  const made = new Date('2026-12-15T04:30:00Z') // 10:00 in India
  expect(requestExpiresAt(made, rules).toISOString()).toBe('2026-12-15T07:30:00.000Z')
  const start = new Date('2026-12-15T12:30:00Z') // 18:00 in India
  expect(canCancel(start, new Date('2026-12-15T08:30:00Z'), rules)).toBe(true) // 14:00
  expect(canCancel(start, new Date('2026-12-15T08:31:00Z'), rules)).toBe(false)
  expect(rulesForCustomers(rules)).toContain(
    'The parlour answers within 3 hours, or the request is declined.',
  )
  expect(rulesForCustomers(rules)).toContain('You can cancel up to 4 hours before your appointment.')
})

// Back to the seeded rules for the other phone size, even if the test failed half way.
test.afterEach(async () => {
  const res = await fetch(
    `${DOCS}/settings/parlour?updateMask.fieldPaths=rules.requestExpiryHours&updateMask.fieldPaths=rules.cancelCutoffHours`,
    {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({
        fields: {
          rules: {
            mapValue: {
              fields: { requestExpiryHours: { integerValue: '4' }, cancelCutoffHours: { integerValue: '3' } },
            },
          },
        },
      }),
    },
  )
  expect(res.ok).toBe(true)
})
