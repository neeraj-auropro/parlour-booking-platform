// Screenshots for a story's PR evidence (UI checklist: 360 px Android + iPhone, light and dark,
// every state). Skipped unless EVIDENCE_DIR is set, e.g.:
//   $env:EVIDENCE_DIR='../execution/.../screenshots'; npm run test:e2e
import { expect, test } from '@playwright/test'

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
}
