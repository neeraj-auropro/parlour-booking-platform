// Shared helpers for e2e specs that use the emulators (ACC-004, ACC-005).
import { expect, type Page } from '@playwright/test'

const STORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
export const PROJECT = process.env.VITE_FIREBASE_PROJECT_ID ?? 'demo-parlour'
export const DOCS = `http://${STORE}/v1/projects/${PROJECT}/databases/(default)/documents`
export const ADMIN = { 'content-type': 'application/json', authorization: 'Bearer owner' } // emulator-only

/**
 * The day the booking tests book on: 3 or more days ahead (parlour time, so inside the notice and window), open
 * all afternoon and evening in the seeded hours — never a Tuesday (weekly off) or a Sunday (closes at 14:00).
 * The tests book times between 12:00 and 19:00 on it.
 */
export function testDay(now = new Date()): string {
  for (let n = 3; ; n++) {
    const day = new Date(now.getTime() + n * 86_400_000).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    })
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
    if (weekday !== 0 && weekday !== 2) return day
  }
}

/** Clicks the Google button and completes the emulator's pop-up as a new Google account. */
export async function googlePopup(page: Page, button: string, who: { email: string; name: string }) {
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: button }).click()
  const popup = await popupOpened
  await popup.waitForLoadState()
  await popup.getByText('Add new account').click()
  await popup.getByLabel('Email').fill(who.email)
  await popup.getByLabel('Display name').fill(who.name)
  // The window closes during the click; dispatch it rather than wait on a closing page (WebKit).
  await popup.getByRole('button', { name: /Sign in with Google/ }).dispatchEvent('click')
}

/** The signed-in user as the Firebase SDK stored it on this phone (IndexedDB). */
export type Stored = { uid: string; isAnonymous: boolean; token: string } | null
// Runs in the browser; written as a string because the e2e TypeScript setup has no DOM types.
const READ_STORED_USER = `new Promise((resolve, reject) => {
  const open = indexedDB.open('firebaseLocalStorageDb')
  open.onerror = () => reject(new Error('no auth store'))
  open.onsuccess = () => {
    const req = open.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll()
    req.onsuccess = () => {
      const u = req.result.map((r) => r.value).find((v) => v && v.uid)
      resolve(u ? { uid: u.uid, isAnonymous: u.isAnonymous, token: u.stsTokenManager.accessToken } : null)
    }
  }
})`
export const storedUser = (page: Page) => page.evaluate<Stored>(READ_STORED_USER)

export const someone = (tag: string) => ({
  email: `${tag}-${String(Date.now())}@gmail.test`,
  name: 'Priya Sharma',
})

export const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

/** The seeded owner's ID token, from the Auth emulator (as if she signed in on her phone). */
export async function ownerToken(): Promise<string> {
  const res = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: process.env.SEED_OWNER_EMAIL ?? '',
        password: process.env.SEED_OWNER_PASSWORD ?? '',
        returnSecureToken: true,
      }),
    },
  )
  expect(res.ok).toBe(true)
  return ((await res.json()) as { idToken: string }).idToken
}

/** CX-001: the seeded home page (name "Parlour", Sample Area, +91 90000 00000, Tuesday closed) is fully shown. */
export async function seesTheHomePage(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Parlour' })).toBeVisible()
  const hero = page.getByRole('region', { name: 'Beauty care, by appointment' })
  await expect(hero.getByRole('img', { name: /illustration/i })).toBeVisible()
  await expect(hero.getByRole('link', { name: 'Book now' })).toBeVisible()
  const hours = page.getByRole('region', { name: 'Hours' })
  await expect(hours).toContainText('Monday10:00 AM – 8:00 PM')
  await expect(hours).toContainText('TuesdayClosed')
  await expect(hours).toContainText('Sunday9:00 AM – 2:00 PM')
  await expect(page.getByRole('region', { name: 'Location' })).toContainText('Sample Area, Hyderabad')
  await expect(page.getByRole('link', { name: 'Call the parlour' })).toHaveAttribute(
    'href',
    'tel:+919000000000',
  )
  await expect(page.getByRole('link', { name: 'Chat on WhatsApp (opens WhatsApp)' })).toHaveAttribute(
    'href',
    'https://wa.me/919000000000',
  )
}
