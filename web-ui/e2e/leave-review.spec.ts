// CX-012 end to end on the emulators (seeded menu and hours), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { timeLabel } from '../src/booking/availability'
import { shortDate } from '../src/booking/blocks'
import { ADMIN, DOCS, storedUser, testDay } from './support'

const DAY = testDay()
const made: string[] = []
const lastWeek = new Date(Date.now() - 7 * 86_400_000).toLocaleDateString('en-CA', {
  timeZone: 'Asia/Kolkata',
})

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
  await fetch(`${DOCS}/slots/${DAY}`, { method: 'DELETE', headers: ADMIN })
})

/** She requests a booking as a guest, so this phone has her session; returns her uid and token. */
async function guestSession(page: Page) {
  await page.goto('/menu')
  await page.getByRole('button', { name: /^Fruit facial/ }).click()
  await page.getByRole('link', { name: 'Pick a time' }).click()
  await page
    .getByRole('group', { name: 'Day' })
    .getByRole('button', { name: shortDate(DAY).split(' ').slice(0, 2).join(' ') })
    .click()
  await page
    .getByRole('group', { name: 'Free times' })
    .getByRole('button', { name: timeLabel('15:00'), exact: true })
    .click()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByLabel('Name').fill('Meena')
  await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('button', { name: 'Request booking' }).click()
  await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
  made.push(`bookings/${new URL(page.url()).pathname.split('/').pop() ?? ''}`)
  const me = await storedUser(page)
  expect(me?.uid ?? '').not.toBe('')
  return { uid: me?.uid ?? '', token: me?.token ?? '' }
}

/** A visit last week marked Done by the owner (BKG-010), as the server holds it. */
async function doneVisit(id: string, customerId: string) {
  made.push(`bookings/${id}`, `reviews/${id}`)
  const res = await fetch(`${DOCS}/bookings/${id}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({
      fields: {
        customerId: { stringValue: customerId },
        status: { stringValue: 'done' },
        date: { stringValue: lastWeek },
        start: { stringValue: '12:00' },
        minutes: { integerValue: '30' },
        items: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    kind: { stringValue: 'service' },
                    id: { stringValue: 's1' },
                    name: { stringValue: 'Eyebrow threading' },
                    minutes: { integerValue: '30' },
                    price: { integerValue: '300' },
                  },
                },
              },
            ],
          },
        },
        totalPrice: { integerValue: '300' },
        note: { stringValue: '' },
        expiryHours: { integerValue: '4' },
        createdAt: { timestampValue: new Date(Date.now() - 8 * 86_400_000).toISOString() },
      },
    }),
  })
  expect(res.ok).toBe(true)
}

/** The review as the server holds it (rules off), or null. */
async function stored(id: string) {
  const res = await fetch(`${DOCS}/reviews/${id}`, { headers: ADMIN })
  if (res.status === 404) return null
  const { fields } = (await res.json()) as { fields: Partial<Record<string, Record<string, unknown>>> }
  return {
    rating: Number(fields.rating?.integerValue),
    comment: fields.comment?.stringValue,
    approved: fields.approved?.booleanValue,
    customerId: fields.customerId?.stringValue,
    keys: Object.keys(fields).sort(),
  }
}

test("AC-1: after a Done visit she leaves a review and it waits for the owner's approval", async ({
  page,
}, info) => {
  test.slow()
  const tag = info.project.name
  const { uid } = await guestSession(page)
  const visit = `rv-done-${tag}`
  await doneVisit(visit, uid)

  // Her status page invites her (BKG-010); the invitation opens the form.
  await page.goto(`/booking/${visit}`)
  await page.getByRole('link', { name: 'Leave a review' }).click()
  await expect(page).toHaveURL(new RegExp(`/booking/${visit}/review$`))
  await expect(page.getByRole('heading', { name: 'Leave a review', level: 1 })).toBeVisible()
  await expect(page.getByText(`${shortDate(lastWeek)} · ${timeLabel('12:00')}`)).toBeVisible()
  const comment = page.getByRole('textbox', { name: 'Your comment (optional)' })
  await comment.fill('Gentle threading, on time.')
  if (tag === 'android') {
    // By keyboard: back from the comment into the stars, then an arrow key picks one; the focus ring shows.
    await comment.focus()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('radio', { name: '5 stars' })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    const four = page.getByRole('radio', { name: '4 stars' })
    await expect(four).toBeFocused()
    await expect(four).toBeChecked()
    const star = page.locator('label', { has: four })
    await expect(star).toHaveCSS('outline-style', 'solid')
    await expect(star).toHaveCSS('outline-width', '3px')
    await page.screenshot({ path: `test-results/evidence/CX-012-focus-${tag}.png` })
  } else {
    // WebKit's Tab skips radios by default (a Safari setting): tap the star.
    await page.getByRole('radio', { name: '4 stars' }).check({ force: true })
  }
  await page.screenshot({ path: `test-results/evidence/CX-012-form-${tag}.png`, fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: `test-results/evidence/CX-012-form-dark-${tag}.png`, fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.getByRole('button', { name: 'Send review' }).click()

  await expect(page.getByRole('heading', { name: 'Thank you!' })).toBeVisible()
  await expect(
    page.getByText("Your review shows on the parlour's page, with your first name, once she approves it."),
  ).toBeVisible()
  await page.screenshot({ path: `test-results/evidence/CX-012-sent-${tag}.png`, fullPage: true })
  // It went to the owner for approval: saved, waiting, with no name or phone in it.
  expect(await stored(visit)).toEqual({
    rating: 4,
    comment: 'Gentle threading, on time.',
    approved: false,
    customerId: uid,
    keys: ['approved', 'bookingId', 'comment', 'createdAt', 'customerId', 'rating'],
  })
})

test('V-1: coming back shows the review she sent, and another customer cannot review her visit', async ({
  page,
}, info) => {
  test.slow()
  const tag = info.project.name
  const { uid, token } = await guestSession(page)
  const mine = `rv-mine-${tag}`
  const theirs = `rv-theirs-${tag}`
  await doneVisit(mine, uid)
  await doneVisit(theirs, `someone-else-${tag}`)

  await page.goto(`/booking/${mine}/review`)
  await page.getByRole('radio', { name: '5 stars' }).check({ force: true })
  await page.getByRole('button', { name: 'Send review' }).click()
  await expect(page.getByRole('heading', { name: 'Thank you!' })).toBeVisible()

  // Coming back: her review, not a second form.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Thank you!' })).toBeVisible()
  await expect(page.getByRole('img', { name: '5 out of 5 stars' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send review' })).toHaveCount(0)

  // A second review of the same visit, written straight to the server as her, is refused.
  const again = await fetch(`${DOCS}/reviews/${mine}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields: { rating: { integerValue: '1' } } }),
  })
  expect(again.status).toBe(403)
  expect((await stored(mine))?.rating).toBe(5)

  // Someone else's Done visit: nothing to review, and nothing written.
  await page.goto(`/booking/${theirs}/review`)
  await expect(page.getByRole('heading', { name: "You can review this visit once it's done" })).toBeVisible()
  await expect(page.getByRole('radiogroup')).toHaveCount(0)
  // Written straight to the server as her, it is refused too.
  const forged = await fetch(`${DOCS}/reviews/${theirs}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      fields: {
        bookingId: { stringValue: theirs },
        customerId: { stringValue: uid },
        rating: { integerValue: '1' },
        comment: { stringValue: '' },
        approved: { booleanValue: false },
      },
    }),
  })
  expect(forged.status).toBe(403)
  expect(await stored(theirs)).toBeNull()
})
