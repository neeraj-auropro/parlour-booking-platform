// ADM-006: owner screens on tablet (768 px) and laptop (1280 px). Runs only on the `tablet` and `laptop` projects
// (e2e/owner-specs.ts WIDE_ONLY); the phone projects keep proving AC-4 with every other owner spec.
import { createRequire } from 'node:module'
import { expect, test, type Page } from '@playwright/test'

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const OWNER = { email: process.env.SEED_OWNER_EMAIL ?? '', password: process.env.SEED_OWNER_PASSWORD ?? '' }
const TABS = [
  { name: 'Today', path: '/owner' },
  { name: 'Requests', path: '/owner/requests' },
  { name: 'Calendar', path: '/owner/calendar' },
  { name: 'Settings', path: '/owner/settings' },
]

async function signIn(page: Page) {
  await page.goto('/owner')
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /^Today · /, level: 1 })).toBeVisible()
}

const box = async (page: Page, selector: Parameters<Page['locator']>[0]) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error('no box for ' + JSON.stringify(selector))
  return b
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate<boolean>('document.documentElement.scrollWidth <= document.documentElement.clientWidth')

test('AC-1: the owner nav is a side column on the left, marks the current page, and the bottom bar is gone', async ({
  page,
}) => {
  await signIn(page)
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  const nav = page.getByRole('navigation', { name: 'Owner' })
  await expect(nav).toHaveCount(1)
  for (const tab of TABS) {
    await nav.getByRole('link', { name: tab.name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${tab.path}$`))
    await expect(nav.getByRole('link', { name: tab.name, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    const n = await nav.boundingBox()
    const m = await box(page, 'main')
    expect(n).not.toBeNull()
    if (!n) return
    expect(n.x).toBeLessThanOrEqual(1) // on the left
    expect(n.height).toBeGreaterThanOrEqual(vp.height - 2) // full height: not a bottom bar
    expect(n.width).toBeLessThan(vp.width / 3)
    expect(m.x).toBeGreaterThanOrEqual(n.x + n.width - 1) // the content sits beside it
  }
})

test('AC-2: the content fills the width up to a readable maximum, with no sideways scroll', async ({
  page,
}) => {
  await signIn(page)
  const vp = page.viewportSize() ?? { width: 0, height: 0 }
  for (const path of [...TABS.map((t) => t.path), '/owner/customers', '/owner/services', '/owner/earnings']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const m = await box(page, 'main')
    expect(m.width, path).toBeGreaterThan(400)
    expect(m.width, path).toBeLessThanOrEqual(1200)
    expect(m.x + m.width, path).toBeLessThanOrEqual(vp.width + 1)
    expect(await noSidewaysScroll(page), path).toBe(true)
  }
})

test('V-4: the side nav works by keyboard, shows focus, has 44 px targets and passes axe in light and dark', async ({
  page,
}) => {
  await signIn(page)
  const nav = page.getByRole('navigation', { name: 'Owner' })
  for (const link of await nav.getByRole('link').all()) {
    const b = await link.boundingBox()
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(b?.width ?? 0).toBeGreaterThanOrEqual(44)
  }
  // Tab until the Requests link has focus (DOM order: content first, then the nav, C-next)
  const requests = nav.getByRole('link', { name: 'Requests', exact: true })
  for (let i = 0; i < 60 && !(await requests.evaluate<boolean>('el => el === document.activeElement')); i++)
    await page.keyboard.press('Tab')
  await expect(requests).toBeFocused()
  expect(await requests.evaluate<string>('el => getComputedStyle(el).outlineStyle')).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/owner\/requests$/)
  await expect(requests).toHaveAttribute('aria-current', 'page')
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.addScriptTag({ path: AXE })
    const ids = await page.evaluate(async () => {
      const axe = (
        window as unknown as { axe: { run: (c: unknown) => Promise<{ violations: { id: string }[] }> } }
      ).axe
      return (await axe.run({ include: [['nav[aria-label="Owner"]']] })).violations.map((v) => v.id)
    })
    expect(ids, scheme).toEqual([])
  }
})

// TODO (next window, before any push): AC-3 (seeded requests and today: cards side by side, action buttons ≥ 44 px),
// V-5 (Decline and Suggest another time dialogs ≤ 400 px and centred) and the toast offset at laptop width.
