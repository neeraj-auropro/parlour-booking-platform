// NTF-007 end to end on the emulators (seeded owner and settings), at phone sizes.
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, DOCS } from './support'

const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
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

const s = (v: string) => ({ stringValue: v })

async function booking(
  id: string,
  customer: { name: string; phone: string },
  service: string,
  extra: object,
) {
  await put(`customers/c-${id}`, { name: s(customer.name), phone: s(customer.phone) })
  await put(`bookings/${id}`, {
    customerId: s(`c-${id}`),
    date: s('2026-12-16'),
    start: s('16:00'),
    minutes: { integerValue: '60' },
    items: {
      arrayValue: {
        values: [
          {
            mapValue: {
              fields: {
                kind: s('service'),
                id: s('s5'),
                name: s(service),
                minutes: { integerValue: '60' },
                price: { integerValue: '900' },
              },
            },
          },
        ],
      },
    },
    totalPrice: { integerValue: '900' },
    note: s(''),
    expiryHours: { integerValue: '4' },
    createdAt: { timestampValue: new Date(Date.now() - 86_400_000).toISOString() },
    ...extra,
  })
}

async function open(page: Page, id: string, name: string) {
  await page.goto(`/owner/booking/${id}`)
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
}

/** The WhatsApp link's number and decoded message; nothing else may ride along in the URL. */
async function whatsapp(page: Page) {
  const link = page.getByRole('link', { name: 'Message on WhatsApp 98765 43210' })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('target', '_blank')
  const url = new URL((await link.getAttribute('href')) ?? '')
  expect(url.origin + url.pathname).toBe('https://wa.me/919876543210')
  expect([...url.searchParams.keys()]).toEqual(['text'])
  expect(url.hash).toBe('')
  return url.searchParams.get('text')
}

test.afterEach(async () => {
  for (const path of made.splice(0)) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
})

test("AC-1: Message on WhatsApp opens WhatsApp to her number with a message for the booking's status", async ({
  page,
}, info) => {
  const id = `wa-suggested-${info.project.name}`
  await booking(id, { name: 'Sneha', phone: '9876543210' }, 'Fruit facial', {
    status: s('suggested'),
    suggestedDate: s('2026-12-17'),
    suggestedStart: s('11:30'),
    suggestedAt: { timestampValue: new Date().toISOString() },
  })
  await open(page, id, 'Sneha')
  const origin = new URL(page.url()).origin
  expect(await whatsapp(page)).toBe(
    `Hello Sneha, this is Parlour. We can't do Wed 16 Dec at 4:00 PM. Could you come on Thu 17 Dec at 11:30 AM instead (Fruit facial)? Please accept it or choose another time.\n\nYour booking: ${origin}/booking/${id}`,
  )
  await page.screenshot({
    path: `test-results/evidence/NTF-007-suggested-${info.project.name}.png`,
    fullPage: true,
  })
  // The owner confirms it elsewhere: the ready message follows the live status.
  await put(`bookings/${id}`, {
    customerId: s(`c-${id}`),
    status: s('confirmed'),
    date: s('2026-12-17'),
    start: s('11:30'),
    minutes: { integerValue: '60' },
    items: {
      arrayValue: {
        values: [
          {
            mapValue: {
              fields: {
                kind: s('service'),
                id: s('s5'),
                name: s('Fruit facial'),
                minutes: { integerValue: '60' },
                price: { integerValue: '900' },
              },
            },
          },
        ],
      },
    },
    totalPrice: { integerValue: '900' },
    note: s(''),
  })
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible()
  expect(await whatsapp(page)).toBe(
    `Hello Sneha, this is Parlour. Your booking for Thu 17 Dec at 11:30 AM (Fruit facial) is confirmed. See you then!\n\nYour booking: ${origin}/booking/${id}`,
  )
})

test('AC-1: the decline reason and an expired suggestion are read from the booking', async ({
  page,
}, info) => {
  const id = `wa-declined-${info.project.name}`
  await booking(id, { name: 'Sneha', phone: '9876543210' }, 'Fruit facial', {
    status: s('declined'),
    declinedAt: { timestampValue: new Date().toISOString() },
    declineReason: s('Fully booked that day'),
  })
  await open(page, id, 'Sneha')
  const origin = new URL(page.url()).origin
  expect(await whatsapp(page)).toBe(
    `Hello Sneha, this is Parlour. Sorry, we can't take your booking request for Wed 16 Dec at 4:00 PM (Fruit facial). Fully booked that day. You're welcome to choose another time.

Your booking: ${origin}/booking/${id}`,
  )
  const other = `wa-expired-${info.project.name}`
  await booking(other, { name: 'Sneha', phone: '9876543210' }, 'Fruit facial', {
    status: s('expired'),
    suggestedDate: s('2026-12-17'),
    suggestedStart: s('11:30'),
  })
  await page.goto(`/owner/booking/${other}`)
  await expect(page.getByRole('heading', { name: 'Sneha', level: 1 })).toBeVisible()
  expect(await whatsapp(page)).toBe(
    `Hello Sneha, this is Parlour. The time we suggested, Thu 17 Dec at 11:30 AM (Fruit facial), has passed without an answer. Please choose another time.

Your booking: ${origin}/booking/${other}`,
  )
})

test('V-1: a name with symbols stays inside the WhatsApp message', async ({ page }, info) => {
  const id = `wa-symbols-${info.project.name}`
  const name = 'Sneha & Co #1 ?x=y+50%'
  await booking(id, { name, phone: '+91 98765-43210' }, 'Facial + Wax & Thread', { status: s('confirmed') })
  await open(page, id, name)
  const origin = new URL(page.url()).origin
  expect(await whatsapp(page)).toBe(
    `Hello ${name}, this is Parlour. Your booking for Wed 16 Dec at 4:00 PM (Facial + Wax & Thread) is confirmed. See you then!\n\nYour booking: ${origin}/booking/${id}`,
  )
  await page.screenshot({
    path: `test-results/evidence/NTF-007-confirmed-${info.project.name}.png`,
    fullPage: true,
  })
})

for (const scheme of ['light', 'dark'] as const) {
  test(`the WhatsApp button is reachable by keyboard, with no console errors (${scheme})`, async ({
    page,
  }, info) => {
    const problems: string[] = []
    page.on('console', (m) => {
      // Windows Playwright-WebKit only: its network layer logs this for Firestore's long-poll (also seen on
      // owner-sign-in without this story's code); it never happens on Linux CI. Anything else counts.
      const webkitTransport = m.text().includes('rewinding of the data stream failed')
      if ((m.type() === 'error' || m.type() === 'warning') && !webkitTransport) problems.push(m.text())
    })
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const id = `wa-keys-${scheme}-${info.project.name}`
    await booking(id, { name: 'Sneha', phone: '9876543210' }, 'Fruit facial', { status: s('requested') })
    await open(page, id, 'Sneha')
    const link = page.getByRole('link', { name: 'Message on WhatsApp 98765 43210' })
    // Tab to it; the focus ring shows (:focus-visible outline from the design tokens). Playwright's WebKit leaves
    // links out of the Tab order (Safari's default), so the keyboard is proved on the Chromium (Android) project.
    if (info.project.name !== 'iphone') {
      const ringed = page.locator('a:focus-visible', { hasText: 'Message on WhatsApp' })
      for (let n = 0; n < 40 && (await ringed.count()) === 0; n++) await page.keyboard.press('Tab')
      await expect(ringed).toHaveCount(1)
      await expect(link).toBeFocused()
      await expect(link).not.toHaveCSS('outline-style', 'none')
    } else await expect(link).toBeVisible()
    await page.screenshot({
      path: `test-results/evidence/NTF-007-requested-${scheme}-${info.project.name}.png`,
      fullPage: true,
    })
    expect(problems).toEqual([])
  })
}
