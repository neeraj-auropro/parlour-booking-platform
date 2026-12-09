// Screenshots for a story's PR evidence (UI checklist: 360 px Android + iPhone, light and dark,
// every state). Skipped unless EVIDENCE_DIR is set, e.g.:
//   $env:EVIDENCE_DIR='../execution/.../screenshots'; npm run test:e2e
import { expect, test } from '@playwright/test'
import { googlePopup, someone } from './support'

const DIR = process.env.EVIDENCE_DIR ?? ''
const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }

test.skip(!DIR, 'set EVIDENCE_DIR to capture screenshots')

const STORY = process.env.EVIDENCE_STORY ?? ''

for (const scheme of ['light', 'dark'] as const) {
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
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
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
}
