// Screenshots for a story's PR evidence (UI checklist: 360 px Android + iPhone, light and dark,
// every state). Skipped unless EVIDENCE_DIR is set, e.g.:
//   $env:EVIDENCE_DIR='../execution/.../screenshots'; npm run test:e2e
import { expect, test } from '@playwright/test'
import { shortDate } from '../src/booking/blocks'
import { parlourDate } from '../src/booking/slots'
import { weekOf } from '../src/owner/calendar/week'
import { ADMIN, DOCS, googlePopup, someone, testDay } from './support'

const DIR = process.env.EVIDENCE_DIR ?? ''
const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

test.skip(!DIR, 'set EVIDENCE_DIR to capture screenshots')

const STORY = process.env.EVIDENCE_STORY ?? ''

for (const scheme of ['light', 'dark'] as const) {
  test(`ADM-003 customer list (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ADM-003', 'EVIDENCE_STORY=ADM-003')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const made: string[] = []
    const put = async (path: string, fields: Record<string, string>) => {
      made.push(path)
      const res = await fetch(`${DOCS}/${path}`, {
        method: 'PATCH',
        headers: ADMIN,
        body: JSON.stringify({
          fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { stringValue: v }])),
        }),
      })
      expect(res.ok).toBe(true)
    }
    const people = [
      ['ev-priya', 'Priya', '9876543210', ['2026-11-15', '2026-10-18', '2026-09-20']],
      ['ev-sneha', 'Sneha', '9123456789', ['2026-12-02']],
      ['ev-ananya', 'Ananya', '9988776655', []],
    ] as const
    for (const [id, name, phone, visits] of people) {
      await put(`customers/${id}`, { name, phone })
      for (const [i, date] of visits.entries())
        await put(`bookings/${id}-${String(i)}`, { customerId: id, status: 'done', date, start: '10:00' })
    }
    try {
      await page.goto('/owner/customers')
      await page.getByLabel('Email').fill(OWNER.email)
      await page.getByLabel('Password').fill(OWNER.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByRole('list', { name: 'Customers' })).toBeVisible()
      await shot('1-list')
      await page.getByRole('searchbox', { name: 'Search' }).fill('priya')
      await shot('2-search-name')
      await page.getByRole('searchbox', { name: 'Search' }).fill('+91 91234')
      await shot('3-search-number')
      await page.getByRole('searchbox', { name: 'Search' }).fill('zz')
      await shot('4-no-match')
      if (info.project.name === 'android' && scheme === 'light') {
        // C-013: the owner also uses tablets and laptops.
        await page.getByRole('searchbox', { name: 'Search' }).fill('')
        await page.setViewportSize({ width: 820, height: 1180 })
        await shot('5-tablet')
        await page.setViewportSize({ width: 1280, height: 800 })
        await shot('6-laptop')
      }
    } finally {
      for (const path of made) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    }
  })
  test(`ADM-004 customer history (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ADM-004', 'EVIDENCE_STORY=ADM-004')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const made: string[] = []
    const str = (v: string) => ({ stringValue: v })
    const put = async (path: string, fields: object) => {
      made.push(path)
      const res = await fetch(`${DOCS}/${path}`, {
        method: 'PATCH',
        headers: ADMIN,
        body: JSON.stringify({ fields }),
      })
      expect(res.ok).toBe(true)
    }
    const items = (...names: string[]) => ({
      arrayValue: {
        values: names.map((name) => ({
          mapValue: {
            fields: {
              kind: str('service'),
              id: str(name),
              name: str(name),
              price: { integerValue: '300' },
              minutes: { integerValue: '30' },
            },
          },
        })),
      },
    })
    await put('customers/ev4-priya', { name: str('Priya'), phone: str('9876543210') })
    await put('customers/ev4-new', { name: str('Ananya'), phone: str('9988776655') })
    await put('customerNotes/ev4-priya', {
      text: str('Sensitive skin — use honey wax.'),
      updatedAt: { timestampValue: new Date().toISOString() },
    })
    const visits = [
      ['2026-11-15', 'done', ['Threading', 'Fruit facial']],
      ['2026-10-18', 'done', ['Threading']],
      ['2026-09-20', 'no-show', ['Waxing']],
      ['2026-08-02', 'done', ['Hair spa']],
    ] as const
    for (const [i, [date, status, names]] of visits.entries())
      await put(`bookings/ev4-priya-${String(i)}`, {
        customerId: str('ev4-priya'),
        status: str(status),
        date: str(date),
        start: str('10:00'),
        items: items(...names),
      })
    try {
      await page.goto('/owner/customers/ev4-priya')
      await page.getByLabel('Email').fill(OWNER.email)
      await page.getByLabel('Password').fill(OWNER.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByRole('list', { name: 'History' })).toBeVisible()
      await shot('1-record')
      await page.getByRole('button', { name: 'Save note' }).click()
      await expect(page.getByText('Note saved.')).toBeVisible()
      const stored = (await (await fetch(`${DOCS}/customerNotes/ev4-priya`, { headers: ADMIN })).json()) as {
        fields: { text: { stringValue: string } }
      }
      expect(stored.fields.text.stringValue).toBe('Sensitive skin — use honey wax.')
      await shot('2-note-saved')
      await page.goto('/owner/customers/ev4-new')
      // History's own line (the header also ends in "No visits yet", in its own span).
      await expect(page.locator('p', { hasText: /^No visits yet$/ })).toBeVisible()
      await shot('3-no-visits')
      if (info.project.name === 'android' && scheme === 'light') {
        // C-013: the owner also uses tablets and laptops.
        await page.goto('/owner/customers/ev4-priya')
        await expect(page.getByRole('list', { name: 'History' })).toBeVisible()
        await page.setViewportSize({ width: 820, height: 1180 })
        await shot('4-tablet')
        await page.setViewportSize({ width: 1280, height: 800 })
        await shot('5-laptop')
      }
    } finally {
      for (const path of made) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    }
  })
  test(`CX-013 install banner, iPhone steps, offline notice (${scheme})`, async ({ page, context }, info) => {
    test.skip(STORY !== 'CX-013', 'EVIDENCE_STORY=CX-013')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png` })
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
    if (info.project.name !== 'iphone') {
      // Android: the banner appears when Chrome offers installation (replayed here as Chrome fires it).
      await page.evaluate(`(() => {
        const e = new Event('beforeinstallprompt', { cancelable: true })
        e.prompt = () => Promise.resolve()
        e.userChoice = Promise.resolve({ outcome: 'dismissed' })
        window.dispatchEvent(e)
      })()`)
    }
    const banner = page.getByRole('region', { name: 'Add to home screen' })
    await banner.scrollIntoViewIfNeeded()
    await shot('1-banner')
    if (info.project.name === 'iphone') {
      await banner.getByRole('button', { name: 'Install' }).click()
      await expect(page.getByRole('dialog', { name: 'Add to your home screen' })).toBeVisible()
      await shot('2-iphone-steps')
      await page.getByRole('button', { name: 'Got it' }).click()
    }
    await context.setOffline(true)
    try {
      await page.evaluate('window.scrollTo(0, 0)')
      await expect(page.getByTestId('offline-notice')).toContainText('Booking needs internet')
      await shot('3-offline')
    } finally {
      await context.setOffline(false)
    }
  })
  test(`CX-003 open-now badge (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'CX-003', 'EVIDENCE_STORY=CX-003')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.getByText(/^● ?(Open now|Opens at|Closed today)/)).toBeVisible()
    await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-1-home.png` })
  })
  test(`CX-001 home page states (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'CX-001', 'EVIDENCE_STORY=CX-001')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/')
    await expect(page.getByRole('region', { name: 'Location' })).toBeVisible()
    await shot('1-home')
    // Loading: the parlour's details are held back.
    let release: () => void = () => undefined
    const held = new Promise<void>((r) => {
      release = r
    })
    await page.route('**/documents/settings/parlour?*', async (route) => {
      await held
      await route.continue()
    })
    await page.reload()
    await expect(page.getByRole('status', { name: /Loading/ }).first()).toBeVisible()
    await shot('2-loading')
    release()
    await expect(page.getByRole('region', { name: 'Location' })).toBeVisible()
    await page.unroute('**/documents/settings/parlour?*')
    // Error: the read fails (offline).
    await page.route('**/documents/settings/parlour?*', (route) => route.abort())
    await page.reload()
    await expect(page.getByRole('alert')).toBeVisible()
    await shot('3-error')
  })
  test(`ACC-003 guest details screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ACC-003', 'EVIDENCE_STORY=ACC-003')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/book/details')
    await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
    await shot('1-details')
    await page.getByLabel('Name').fill('Sneha')
    await page.getByLabel('Phone (WhatsApp)').fill('98765')
    await page.getByRole('button', { name: 'Review booking' }).click()
    await expect(page.getByText('Enter a 10-digit mobile number.')).toBeVisible()
    await shot('2-error')
  })

  test(`ACC-001 owner sign-in screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ACC-001', 'EVIDENCE_STORY=ACC-001')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner')
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await shot('1-sign-in')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await shot('2-error')
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
    await shot('3-dashboard')
  })
  test(`ACC-002 owner sign-out screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ACC-002', 'EVIDENCE_STORY=ACC-002')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
    await shot('1-settings-account')
    await page.getByRole('button', { name: 'Sign out everywhere' }).click()
    await expect(page.getByRole('dialog', { name: 'Sign out on all devices?' })).toBeVisible()
    await shot('2-confirm-everywhere')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await page.waitForURL((u) => u.pathname === '/owner', { waitUntil: 'load' })
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await shot('3-signed-out')
    await page.goto('/owner?signedout=all')
    await expect(page.getByText('You were signed out on all devices.')).toBeVisible()
    await shot('4-signed-out-everywhere-notice')
  })
  test(`ACC-004 Google sign-in screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ACC-004', 'EVIDENCE_STORY=ACC-004')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/me')
    await expect(page.getByRole('heading', { name: 'Rebook in two taps' })).toBeVisible()
    await shot('1-sign-in')
    await page.goto('/book/details')
    await page.getByLabel('Name').fill('Priya')
    await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
    const closed = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Or sign in with Google' }).click()
    await (await closed).close()
    await expect(page.getByRole('status')).toHaveText('Sign-in was cancelled.', { timeout: 20_000 })
    await shot('2-details-cancelled')
    await page.getByRole('button', { name: 'Review booking' }).click()
    await expect(page.getByRole('heading', { name: 'Review & request' })).toBeVisible()
    await page.goto('/me')
    const opened = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Continue with Google' }).click()
    const popup = await opened
    await popup.getByText('Add new account').click()
    await popup.getByLabel('Email').fill(`ev-${info.project.name}-${scheme}-${String(Date.now())}@gmail.test`)
    await popup.getByLabel('Display name').fill('Priya Sharma')
    // The window closes during the click; dispatch it rather than wait on a closing page (WebKit).
    await popup.getByRole('button', { name: /Sign in with Google/ }).dispatchEvent('click')
    await expect(page.getByText('Is 98765 43210 your WhatsApp number?')).toBeVisible()
    await shot('3-confirm-number')
    await page.getByRole('button', { name: 'Yes, it’s mine' }).click()
    await expect(page.getByText('Your earlier bookings are in your account.')).toBeVisible()
    await shot('4-linked')
  })
  test(`ACC-005 profile screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ACC-005', 'EVIDENCE_STORY=ACC-005')
    test.slow()
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/me')
    await googlePopup(page, 'Continue with Google', someone(`ev5-${info.project.name}-${scheme}`))
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
    await shot('1-profile')
    await page.getByLabel('Name').fill('')
    await page.getByLabel('Phone (WhatsApp)').fill('12345')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Enter your name.')).toBeVisible()
    await shot('2-errors')
    await page.getByLabel('Name').fill('Priya Reddy')
    await page.getByLabel('Phone (WhatsApp)').fill('91234 56780')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Saved.')).toBeVisible()
    await shot('3-saved')
  })
  test(`SET-001 categories screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-001', 'EVIDENCE_STORY=SET-001')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('link', { name: /Categories/ })).toBeVisible()
    await shot('1-settings')
    await page.getByRole('link', { name: /Categories/ }).click()
    await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible()
    await shot('2-categories')
    await page.getByRole('button', { name: 'Delete Threading' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await shot('3-cannot-delete')
    if (info.project.name === 'android' && scheme === 'light') {
      // C-013: the owner also uses tablets and laptops.
      await page.setViewportSize({ width: 820, height: 1180 })
      await shot('4-tablet')
      await page.setViewportSize({ width: 1280, height: 800 })
      await shot('5-laptop')
    }
  })
  test(`SET-002 services screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-002', 'EVIDENCE_STORY=SET-002')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/services')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Services', level: 1 })).toBeVisible()
    await shot('1-services')
    await page.getByRole('button', { name: 'Add a service' }).click()
    await page.getByLabel('Name').fill('Odd length')
    await page.getByLabel('Duration (minutes)').fill('20')
    await page.getByRole('button', { name: 'Save service' }).click()
    await expect(page.getByText('Enter the price in rupees.')).toBeVisible()
    await shot('2-errors')
  })
  test(`SET-004 hide service screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-004', 'EVIDENCE_STORY=SET-004')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto('/owner/settings/services')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    const toggle = page.getByRole('switch', { name: 'Upper lip shown' })
    await toggle.click()
    await expect(page.getByText('Hidden from customers', { exact: true })).toBeVisible()
    await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-1-hidden.png`, fullPage: true })
    await toggle.click()
    await expect(page.getByText('Hidden from customers', { exact: true })).toHaveCount(0)
  })
  test(`SET-003 edit service screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-003', 'EVIDENCE_STORY=SET-003')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto('/owner/settings/services')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Edit Gold facial' }).click()
    await expect(page.getByLabel('Name')).toHaveValue('Gold facial')
    await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-1-edit.png`, fullPage: true })
  })
  test(`SET-006 hours screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-006', 'EVIDENCE_STORY=SET-006')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/hours')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Hours & days off', level: 1 })).toBeVisible()
    await shot('1-week')
    await page.getByRole('button', { name: 'Edit Wednesday' }).click()
    await page.getByLabel('Closes').fill('09:00')
    await page.getByRole('button', { name: 'Save Wednesday' }).click()
    await expect(page.getByText('Closing time must be after opening time.')).toBeVisible()
    await shot('2-edit-error')
  })

  test(`SET-007 break screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-007', 'EVIDENCE_STORY=SET-007')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/hours')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    const card = page.getByRole('region', { name: 'Daily break' })
    await expect(card.getByText('13:30–14:30')).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await shot('1-break')
    await page.getByRole('button', { name: 'Edit break' }).click()
    await page.getByLabel('Ends').fill('13:00')
    await page.getByRole('button', { name: 'Save break' }).click()
    await expect(page.getByText('The break must end after it starts.')).toBeVisible()
    await shot('2-edit-error')
  })

  test(`SET-005 package screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-005', 'EVIDENCE_STORY=SET-005')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/packages')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Festival ready', level: 2 })).toBeVisible()
    await shot('1-list')
    await page.getByRole('button', { name: 'Add a package' }).click()
    await page.getByLabel('Name').fill('Glow duo')
    await page.getByLabel('Package price (₹)').fill('2500')
    await page.getByRole('checkbox', { name: /Fruit facial/ }).check()
    await page.getByRole('checkbox', { name: /Hair spa/ }).check()
    await page.getByRole('button', { name: 'Save package' }).click()
    await expect(
      page.getByText('The package price must be below the full price (₹2,100) so customers save.'),
    ).toBeVisible()
    await shot('2-form-error')
    await page.getByLabel('Package price (₹)').fill('1800')
    await expect(page.getByText('Full price ₹2,100 · 2 hr · customers save ₹300')).toBeVisible()
    await shot('3-form-summary')
  })

  test(`SET-010 booking rules screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-010', 'EVIDENCE_STORY=SET-010')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/rules')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('14 days ahead', { exact: true })).toBeVisible()
    await shot('1-rules')
    await page.getByRole('button', { name: 'Change book up to' }).click()
    await page.getByLabel('Days ahead').fill('400')
    await page.getByRole('button', { name: 'Save book up to' }).click()
    await expect(page.getByText('Enter a whole number of days from 1 to 365.')).toBeVisible()
    await shot('2-edit-error')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Change start times every' }).click()
    await page.getByLabel('Minutes between start times').selectOption('30')
    await page.getByRole('button', { name: 'Save start times every' }).click()
    await expect(page.getByText(/don't fit 30-minute steps/)).toBeVisible()
    await shot('3-step-misfits')
    await page.getByRole('button', { name: 'Change start times every' }).click()
    await page.getByLabel('Minutes between start times').selectOption('15')
    await page.getByRole('button', { name: 'Save start times every' }).click()
    await expect(page.getByText(/don't fit/)).toHaveCount(0)
  })

  test(`SET-011 request rules screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-011', 'EVIDENCE_STORY=SET-011')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/owner/settings/rules')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('4 hours, then auto-decline', { exact: true })).toBeVisible()
    await shot('1-rules')
    await page.getByRole('button', { name: 'Change customers can cancel until' }).click()
    await page.getByLabel('Hours before').fill('73')
    await page.getByRole('button', { name: 'Save customers can cancel until' }).click()
    await expect(page.getByText('Enter a whole number of hours from 0 to 72.')).toBeVisible()
    await shot('2-edit-error')
  })

  test(`SET-008 days off screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'SET-008', 'EVIDENCE_STORY=SET-008')
    test.slow()
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const day = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    })
    const patch = (path: string, fields: object) =>
      fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) })
    await patch('customers/ev-008', { name: { stringValue: 'Meena' } })
    await patch('bookings/ev-008', {
      customerId: { stringValue: 'ev-008' },
      date: { stringValue: day },
      start: { stringValue: '11:00' },
      minutes: { integerValue: '60' },
      status: { stringValue: 'confirmed' },
      services: {
        arrayValue: { values: [{ mapValue: { fields: { name: { stringValue: 'Gold facial' } } } }] },
      },
    })
    try {
      await page.goto('/owner/settings/days-off')
      await page.getByLabel('Email').fill(OWNER.email)
      await page.getByLabel('Password').fill(OWNER.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByText('No days off planned.')).toBeVisible()
      await shot('1-empty')
      await page.getByRole('button', { name: 'Block dates' }).click()
      await page.getByLabel('From', { exact: true }).fill(day)
      await page.getByLabel('To', { exact: true }).fill(day)
      await page.getByRole('switch', { name: 'Whole day' }).click()
      await page.getByLabel('Starts').fill('13:00')
      await page.getByLabel('Ends').fill('12:00')
      await page.getByRole('button', { name: 'Save block' }).click()
      await expect(page.getByText('The end must be after the start.')).toBeVisible()
      await shot('2-form-error')
      await page.getByLabel('Starts').fill('10:00')
      await page.getByLabel('Ends').fill('13:00')
      await page.getByLabel('Reason customers see').fill('Bridal booking outside')
      await page.getByRole('button', { name: 'Save block' }).click()
      await expect(page.getByRole('button', { name: 'Block anyway' })).toBeFocused()
      await shot('3-warning')
      await page.getByRole('button', { name: 'Block anyway' }).click()
      await expect(page.getByText('Customers see: Bridal booking outside')).toBeVisible()
      await shot('4-list')
    } finally {
      const list = (await (await fetch(`${DOCS}/blocks`)).json()) as { documents?: { name: string }[] }
      const ids = (list.documents ?? []).map((d) => `blocks/${d.name.split('/').pop() ?? ''}`)
      for (const path of [...ids, 'bookings/ev-008', 'customers/ev-008'])
        await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    }
  })

  test(`BKG-001 menu screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'BKG-001', 'EVIDENCE_STORY=BKG-001')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    await page.goto('/menu')
    await expect(page.getByRole('button', { name: /^Fruit facial/ })).toBeVisible()
    await shot('1-menu')
    await page.getByRole('button', { name: /^Fruit facial/ }).click()
    await page.getByRole('button', { name: /^Eyebrow threading/ }).click()
    await expect(page.getByRole('region', { name: 'Your selection' })).toContainText('2 selected')
    await shot('2-selected')
    await page.getByRole('button', { name: 'Facial', exact: true }).click()
    await shot('3-category')
  })

  test(`BKG-002 pick a time screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'BKG-002', 'EVIDENCE_STORY=BKG-002')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const day = testDay()
    await fetch(`${DOCS}/slots/${day}?updateMask.fieldPaths=holds`, {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({
        fields: {
          holds: {
            mapValue: {
              fields: {
                e1: {
                  mapValue: { fields: { start: { stringValue: '11:00' }, minutes: { integerValue: '15' } } },
                },
              },
            },
          },
        },
      }),
    })
    try {
      await page.goto('/book/slots')
      await expect(page.getByText('Pick a service first')).toBeVisible()
      await shot('1-nothing-picked')
      await page.goto('/menu')
      await page.getByRole('button', { name: /^Fruit facial/ }).click()
      await page.getByRole('link', { name: 'Pick a time' }).click()
      await page
        .getByRole('group', { name: 'Day' })
        .getByRole('button', { name: shortDate(day), exact: true })
        .click()
      await expect(page.getByRole('button', { name: '11:00 AM full' })).toBeDisabled()
      await page.getByRole('button', { name: '4:00 PM' }).click()
      await shot('2-times')
    } finally {
      await fetch(`${DOCS}/slots/${day}`, { method: 'DELETE', headers: ADMIN })
    }
  })

  test(`BKG-003 review & request screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'BKG-003', 'EVIDENCE_STORY=BKG-003')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    // Open all afternoon and evening, inside the notice and window (support.ts).
    const day = testDay()
    await page.goto('/book/confirm')
    await expect(page.getByRole('link', { name: 'Choose services' })).toBeVisible()
    await shot('1-nothing-picked')
    await page.goto('/menu')
    await page.getByRole('button', { name: /^Fruit facial/ }).click()
    await page.getByRole('button', { name: /^Eyebrow threading/ }).click()
    await page.getByRole('link', { name: 'Pick a time' }).click()
    await page
      .getByRole('group', { name: 'Day' })
      .getByRole('button', { name: shortDate(day), exact: true })
      .click()
    await page.getByRole('button', { name: '4:00 PM' }).click()
    await page.getByRole('link', { name: 'Continue' }).click()
    await page.getByLabel('Name').fill('Sneha')
    await page.getByLabel('Phone (WhatsApp)').fill('98765 43210')
    await page.getByLabel('Note for the parlour (optional)').fill('Sensitive skin, please use mild products')
    await page.getByRole('button', { name: 'Review booking' }).click()
    await expect(page.getByRole('button', { name: 'Request booking' })).toBeVisible()
    await shot('2-review')
    await page.getByRole('button', { name: 'Request booking' }).click()
    await expect(page.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
    await expect(page.getByText(/will answer by/)).toBeVisible()
    await shot('3-waiting')
    const id = new URL(page.url()).pathname.split('/').pop() ?? ''
    await fetch(`${DOCS}/bookings/${id}`, { method: 'DELETE', headers: ADMIN })
  })

  test(`BKG-004 held time screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'BKG-004', 'EVIDENCE_STORY=BKG-004')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    // Open all afternoon and evening, inside the notice and window (support.ts).
    const day = testDay()
    // Someone else's Requested booking holds 16:00–17:00.
    await fetch(`${DOCS}/slots/${day}?updateMask.fieldPaths=holds`, {
      method: 'PATCH',
      headers: ADMIN,
      body: JSON.stringify({
        fields: {
          holds: {
            mapValue: {
              fields: {
                r1: {
                  mapValue: { fields: { start: { stringValue: '16:00' }, minutes: { integerValue: '60' } } },
                },
              },
            },
          },
        },
      }),
    })
    try {
      await page.goto('/menu')
      await page.getByRole('button', { name: /^Fruit facial/ }).click()
      await page.getByRole('link', { name: 'Pick a time' }).click()
      await page
        .getByRole('group', { name: 'Day' })
        .getByRole('button', { name: shortDate(day), exact: true })
        .click()
      await expect(page.getByRole('button', { name: '4:00 PM full' })).toBeDisabled()
      await page.getByRole('button', { name: '4:00 PM full' }).scrollIntoViewIfNeeded()
      await shot('1-held-time')
    } finally {
      await fetch(`${DOCS}/slots/${day}`, { method: 'DELETE', headers: ADMIN })
    }
  })

  test(`CX-005 gallery screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'CX-005', 'EVIDENCE_STORY=CX-005')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const tiles = page.getByRole('list', { name: 'Photos' }).getByRole('listitem')
    // Loading: the files held back, only the blurred previews; the second photo fails.
    let hold = true
    await page.route('**/gallery/*.webp', async (route) => {
      if (route.request().url().includes('sample-02-')) return route.abort()
      while (hold) await new Promise((r) => setTimeout(r, 50))
      return route.continue()
    })
    await page.goto('/gallery')
    await expect(tiles.first()).toHaveAttribute('data-state', 'loading')
    await shot('1-loading')
    hold = false
    await expect(tiles.first()).toHaveAttribute('data-state', 'loaded')
    await expect(tiles.nth(1)).toHaveAttribute('data-state', 'error')
    await shot('2-grid-with-error')
    await page.unroute('**/gallery/*.webp')
    await tiles.nth(1).getByRole('button', { name: 'Try again' }).click()
    await expect(tiles.nth(1)).toHaveAttribute('data-state', 'loaded')
    await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: 'Bridal' }).click()
    await shot('3-bridal')
    await tiles.first().getByRole('button').click()
    await expect(page.getByRole('dialog').getByRole('img').first()).toBeVisible()
    await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-4-full-screen.png` })
    // Laptop and tablet (C-013): the same screen wider.
    for (const [name, width, height] of [
      ['5-tablet', 768, 1024],
      ['6-laptop', 1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}-full-screen.png` })
    }
  })
  test(`ADM-001 today screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ADM-001', 'EVIDENCE_STORY=ADM-001')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const tag = `ev-${info.project.name}-${scheme}`
    const made: string[] = []
    const put = async (path: string, fields: Record<string, unknown>) => {
      made.push(path)
      await fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) })
    }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
    const booking = (
      who: string,
      status: string,
      date: string,
      start: string,
      name: string,
      price: number,
    ) => ({
      customerId: { stringValue: who },
      status: { stringValue: status },
      date: { stringValue: date },
      start: { stringValue: start },
      minutes: { integerValue: '60' },
      items: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  kind: { stringValue: 'service' },
                  id: { stringValue: 's1' },
                  name: { stringValue: name },
                  minutes: { integerValue: '60' },
                  price: { integerValue: String(price) },
                },
              },
            },
          ],
        },
      },
      totalPrice: { integerValue: String(price) },
      note: { stringValue: '' },
      expiryHours: { integerValue: '4' },
      createdAt: { timestampValue: new Date().toISOString() },
    })
    try {
      await page.goto('/owner')
      await page.getByLabel('Email').fill(OWNER.email)
      await page.getByLabel('Password').fill(OWNER.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
      // Loading: once signed in, hold the live channel open and reload, so the day never arrives (best effort:
      // skipped if the screen can't be caught in that state).
      await page.route('**/google.firestore.v1.Firestore/Listen/**', () => undefined)
      await page.reload()
      const loading = page.getByLabel('Loading today')
      if (
        await loading.waitFor({ timeout: 5_000 }).then(
          () => true,
          () => false,
        )
      )
        await shot('0-loading')
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.reload()
      await expect(page.getByText('No bookings today')).toBeVisible()
      await shot('1-empty')
      for (const [id, name] of [
        ['a', 'Sneha'],
        ['b', 'Priya'],
        ['c', 'Lakshmi'],
      ] as const)
        await put(`customers/${tag}-${id}`, {
          name: { stringValue: name },
          phone: { stringValue: '9876543210' },
        })
      await put(
        `bookings/${tag}-a`,
        booking(`${tag}-a`, 'requested', testDay(), '16:00', 'Fruit facial', 900),
      )
      await put(
        `bookings/${tag}-b`,
        booking(`${tag}-b`, 'confirmed', today, '10:30', 'Eyebrow threading', 100),
      )
      await put(`bookings/${tag}-c`, booking(`${tag}-c`, 'confirmed', today, '17:00', 'Hair spa', 1200))
      await expect(
        page.getByRole('list', { name: "Today's appointments" }).getByText('Lakshmi'),
      ).toBeVisible()
      await expect(page.getByRole('region', { name: 'Waiting for your answer' })).toBeVisible()
      await shot('2-today')
      if (info.project.name === 'android' && scheme === 'light') {
        // C-013: the owner also uses tablets and laptops.
        await page.setViewportSize({ width: 820, height: 1180 })
        await shot('3-tablet')
        await page.setViewportSize({ width: 1280, height: 800 })
        await shot('4-laptop')
      }
    } finally {
      for (const path of made) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    }
  })

  test(`ADM-002 week calendar screens (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ADM-002', 'EVIDENCE_STORY=ADM-002')
    test.slow()
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const shot = (name: string) =>
      page.screenshot({ path: `${DIR}/${info.project.name}-${scheme}-${name}.png`, fullPage: true })
    const tag = `ev2-${info.project.name}-${scheme}`
    const made: string[] = []
    const put = async (path: string, fields: Record<string, unknown>) => {
      made.push(path)
      await fetch(`${DOCS}/${path}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) })
    }
    const day = testDay()
    const booking = (who: string, status: string, start: string, name: string, price: number) => ({
      customerId: { stringValue: who },
      status: { stringValue: status },
      date: { stringValue: day },
      start: { stringValue: start },
      minutes: { integerValue: '60' },
      items: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  kind: { stringValue: 'service' },
                  id: { stringValue: 's1' },
                  name: { stringValue: name },
                  minutes: { integerValue: '60' },
                  price: { integerValue: String(price) },
                },
              },
            },
          ],
        },
      },
      totalPrice: { integerValue: String(price) },
      note: { stringValue: '' },
      expiryHours: { integerValue: '4' },
      createdAt: { timestampValue: new Date().toISOString() },
    })
    const calendar = page.getByRole('navigation', { name: 'Owner' }).getByRole('link', { name: 'Calendar' })
    const next = page.getByRole('button', { name: 'Next week' })
    try {
      await page.goto('/owner')
      await page.getByLabel('Email').fill(OWNER.email)
      await page.getByLabel('Password').fill(OWNER.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
      await calendar.click()
      await expect(page.getByRole('region')).toHaveCount(7)
      // Loading: once signed in, hold the live channel open and reload (best effort).
      await page.route('**/google.firestore.v1.Firestore/Listen/**', () => undefined)
      await page.reload()
      const loading = page.getByLabel('Loading the week')
      if (
        await loading.waitFor({ timeout: 5_000 }).then(
          () => true,
          () => false,
        )
      )
        await shot('0-loading')
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.reload()
      await expect(page.getByRole('region')).toHaveCount(7)
      // Empty: a week far ahead, with nothing booked.
      for (let i = 0; i < 8; i++) await next.click()
      await expect(page.getByRole('region')).toHaveCount(7)
      await shot('1-empty-week')
      await page.getByRole('button', { name: 'This week' }).click()
      // Success: the week that holds the test day, with bookings and a blocked time.
      for (const [id, name] of [
        ['a', 'Sneha'],
        ['b', 'Priya'],
        ['c', 'Lakshmi'],
      ] as const)
        await put(`customers/${tag}-${id}`, {
          name: { stringValue: name },
          phone: { stringValue: '9876543210' },
        })
      await put(`bookings/${tag}-a`, booking(`${tag}-a`, 'requested', '16:00', 'Fruit facial', 900))
      await put(`bookings/${tag}-b`, booking(`${tag}-b`, 'confirmed', '10:30', 'Eyebrow threading', 100))
      await put(`bookings/${tag}-c`, booking(`${tag}-c`, 'confirmed', '17:00', 'Hair spa', 1200))
      await put(`blocks/${tag}`, {
        from: { stringValue: day },
        to: { stringValue: day },
        start: { stringValue: '13:00' },
        end: { stringValue: '14:00' },
        reason: { stringValue: 'Personal work' },
      })
      const weeks = Math.round(
        (Date.parse(weekOf(day)[0] ?? day) - Date.parse(weekOf(parlourDate(new Date()))[0] ?? day)) /
          (7 * 86_400_000),
      )
      for (let i = 0; i < weeks; i++) await next.click()
      const card = page.getByRole('region', { name: new RegExp(`^${shortDate(day)}`) })
      await expect(card.getByText('Lakshmi')).toBeVisible()
      await expect(card.getByText(/Personal work/)).toBeVisible()
      await card.scrollIntoViewIfNeeded()
      await shot('2-week')
      if (info.project.name === 'android' && scheme === 'light') {
        // C-013: the owner also uses tablets and laptops.
        await page.setViewportSize({ width: 820, height: 1180 })
        await shot('3-tablet')
        await page.setViewportSize({ width: 1280, height: 800 })
        await shot('4-laptop')
      }
    } finally {
      for (const path of made) await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: ADMIN })
    }
  })

  test(`CX-006 before and after (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'CX-006', 'EVIDENCE_STORY=CX-006')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const path = (name: string) => `${DIR}/${info.project.name}-${scheme}-${name}.png`
    await page.goto('/gallery')
    await page
      .getByRole('group', { name: 'Categories' })
      .getByRole('button', { name: 'Before / after' })
      .click()
    const card = page.getByTestId('compare-area').first()
    await expect(page.getByRole('slider').first()).toHaveAttribute('aria-valuenow', '50')
    await page.waitForFunction('[...document.images].slice(0, 2).every((i) => i.complete)')
    await page.screenshot({ path: path('1-middle') })
    const box = await card.boundingBox()
    if (!box) throw new Error('no card')
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 5 })
    await page.screenshot({ path: path('2-dragged') })
    await page.mouse.up()
    await page.getByRole('slider').first().focus()
    await page.keyboard.press('End')
    await page.screenshot({ path: path('3-keyboard-end') })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.screenshot({ path: path('4-laptop'), fullPage: true })
  })
  test(`CX-002 service menu and the owner's description field (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'CX-002', 'EVIDENCE_STORY=CX-002')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const path = (name: string) => `${DIR}/${info.project.name}-${scheme}-${name}.png`
    await page.goto('/menu')
    const facial = page.getByRole('region', { name: 'Facial' })
    // The menu can take a while on a busy machine; screenshots only once it has loaded.
    await expect(facial.getByTestId('service-description').first()).toBeVisible({ timeout: 15_000 })
    await page.screenshot({ path: path('1-menu') })
    await facial.scrollIntoViewIfNeeded()
    await page.screenshot({ path: path('2-descriptions') })
    await facial.getByRole('button', { name: /^Fruit facial/ }).click()
    await expect(page.getByRole('region', { name: 'Your selection' })).toContainText('1 selected')
    await page.screenshot({ path: path('3-added') })
    await page.goto('/owner/settings/services')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Edit Fruit facial' }).click()
    const field = page.getByLabel('Description (optional)')
    await field.scrollIntoViewIfNeeded()
    await page.screenshot({ path: path('4-owner-field') })
    await field.fill('x'.repeat(121))
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Keep it to 120 characters or fewer.')).toBeVisible()
    await field.scrollIntoViewIfNeeded()
    await page.screenshot({ path: path('5-owner-too-long') })
  })
  test(`ADM-006 owner screens at phone, tablet and laptop width (${scheme})`, async ({ page }, info) => {
    test.skip(STORY !== 'ADM-006', 'EVIDENCE_STORY=ADM-006')
    test.slow()
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.goto('/owner')
    await page.getByLabel('Email').fill(OWNER.email)
    await page.getByLabel('Password').fill(OWNER.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
    const screens = [
      '/owner',
      '/owner/requests',
      '/owner/calendar',
      '/owner/customers',
      '/owner/settings/services',
    ]
    for (const [label, size] of [
      ['phone', null],
      ['tablet', { width: 768, height: 1024 }],
      ['laptop', { width: 1280, height: 800 }],
    ] as const) {
      if (size) await page.setViewportSize(size)
      for (const s of screens) {
        await page.goto(s)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.waitForTimeout(1500) // let the lists arrive
        const name = s === '/owner' ? 'today' : (s.split('/').pop() ?? 'screen')
        await page.screenshot({
          path: `${DIR}/${info.project.name}-${scheme}-${label}-${name}.png`,
          fullPage: true,
        })
      }
    }
  })
}
