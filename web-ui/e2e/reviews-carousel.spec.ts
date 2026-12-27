// CX-008 end to end on the emulators, at phone sizes: approved reviews on the home page; waiting ones never.
import { expect, test } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const SHOTS = '../execution/customer-experience/showcase/reviews-carousel/screenshots'
const made: string[] = []

async function put(path: string, fields: object) {
  made.push(path)
  const res = await fetch(`${DOCS}/${path}`, {
    method: 'PATCH',
    headers: ADMIN,
    body: JSON.stringify({ fields }),
  })
  expect(res.ok).toBe(true)
}

/** A review for a Done visit; `firstName` given = the owner showed it on the site (C-085). */
async function review(id: string, comment: string, rating: number, firstName?: string) {
  const at = { timestampValue: new Date().toISOString() }
  await put(`reviews/${id}`, {
    bookingId: { stringValue: id },
    customerId: { stringValue: `cust-${id}` },
    rating: { integerValue: String(rating) },
    comment: { stringValue: comment },
    approved: { booleanValue: firstName !== undefined },
    createdAt: at,
    ...(firstName !== undefined ? { decidedAt: at, firstName: { stringValue: firstName } } : {}),
  })
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test('AC-1: approved reviews show on the home page with first name, rating and comment', async ({
  page,
}, info) => {
  const tag = info.project.name
  await review(`cx8-a-${tag}`, `Gentle threading, always on time (${tag}).`, 5, 'Priya')
  await review(`cx8-b-${tag}`, `Booked in a minute, loved the facial (${tag}).`, 4, 'Sneha')
  await page.goto('/')
  const section = page.getByRole('region', { name: 'What customers say' })
  const priya = section
    .getByRole('listitem')
    .filter({ hasText: `Gentle threading, always on time (${tag}).` })
  await expect(priya.getByRole('img', { name: '5 out of 5 stars' })).toBeVisible()
  await expect(priya.getByText('— Priya')).toBeVisible()
  const sneha = section
    .getByRole('listitem')
    .filter({ hasText: `Booked in a minute, loved the facial (${tag}).` })
  await expect(sneha.getByRole('img', { name: '4 out of 5 stars' })).toBeAttached()
  await expect(sneha.getByText('— Sneha')).toBeAttached()
  // C-056: the Gallery link beside the heading opens the gallery.
  await section.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/AC-1-home-reviews-${tag}.png` })
  // The row scrolls inside itself; the page never scrolls sideways at phone width.
  expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  await section.getByRole('link', { name: 'Gallery' }).click()
  await expect(page).toHaveURL(/\/gallery$/)
})

test('V-1: a review waiting for approval is never shown on the home page', async ({ page }, info) => {
  const tag = info.project.name
  await review(`cx8-w-${tag}`, `Waiting review (${tag}).`, 2)
  await review(`cx8-s-${tag}`, `Shown review (${tag}).`, 5, 'Asha')
  await page.goto('/')
  await expect(page.getByText(`Shown review (${tag}).`)).toBeAttached()
  await expect(page.getByText(`Waiting review (${tag}).`)).toHaveCount(0)
})
