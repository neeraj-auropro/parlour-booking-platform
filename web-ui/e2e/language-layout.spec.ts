// LNG-001 AC-5, AC-6: Telugu text is drawn in its font and fits, on both phones, a tablet and a laptop.
// Run: npm run test:e2e (projects android, iphone, tablet, laptop). LNG_SHOTS=<dir> also saves screenshots.
import { expect, test, type Page } from '@playwright/test'
import { translate } from '../src/i18n/catalogue'

const te = (key: Parameters<typeof translate>[1]) => translate('te', key)
const SHOTS = process.env.LNG_SHOTS ?? ''
const TELUGU_DIGITS = /[౦-౯]/

// Runs in the browser (the e2e TypeScript setup has no DOM types).
const FONT_LOADED = `document.fonts.ready.then(() =>
  document.fonts.check('16px "Noto Sans Telugu Variable"', 'తెలుగు') &&
  [...document.fonts].some((f) => f.family.includes('Noto Sans Telugu') && f.status === 'loaded'))`
// Nothing scrolls sideways, and no element that hides its overflow cuts its content: sideways (except a one-line
// .truncate, which ellipsises owner-typed text by design) or top to bottom (Telugu vowel signs above and below the
// line, clamped headings). Screen-reader-only text hides overflow on purpose and is skipped.
const FITS = `(() => {
  if (document.documentElement.scrollWidth > window.innerWidth) return 'page scrolls sideways'
  for (const el of document.querySelectorAll('body *')) {
    if (el.matches('.sr-only') || el.clientWidth <= 1 || el.clientHeight <= 1) continue
    const s = getComputedStyle(el)
    const hidesX = ['hidden', 'clip'].includes(s.overflowX)
    const hidesY = ['hidden', 'clip'].includes(s.overflowY)
    if (hidesX && !el.matches('.truncate') && el.scrollWidth > el.clientWidth + 1)
      return 'clipped sideways: ' + el.textContent.slice(0, 40)
    if (hidesY && el.scrollHeight > el.clientHeight + 2) return 'clipped top to bottom: ' + el.textContent.slice(0, 40)
  }
  return 'ok'
})()`
// The header's controls and the page title never overlap one another.
const NO_OVERLAP = `(() => {
  const boxes = [
    ...document.querySelectorAll('header button, header a, main h1'),
  ].map((el) => [el.textContent.trim().slice(0, 20), el.getBoundingClientRect()]).filter(([, r]) => r.width && r.height)
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, ra] = boxes[i], [b, rb] = boxes[j]
      if (ra.left < rb.right - 1 && rb.left < ra.right - 1 && ra.top < rb.bottom - 1 && rb.top < ra.bottom - 1)
        return a + ' overlaps ' + b
    }
  return 'ok'
})()`

async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-te-${name}.png`, fullPage: true })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript("localStorage.setItem('parlour-lang', 'te')")
})

test('AC-6: the Telugu home and header use Noto Sans Telugu and nothing is cut off or overlaps', async ({
  page,
}, info) => {
  const problems: string[] = []
  const fonts: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('noto-sans-telugu')) fonts.push(r.url())
  })
  page.on('console', (m) => {
    if (
      (m.type() === 'error' || m.type() === 'warning') &&
      !m.text().includes('rewinding of the data stream')
    )
      problems.push(m.text())
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: te('home.bookNow') })).toBeVisible()
  await expect(page.getByRole('region', { name: te('home.hours.title') })).toBeVisible()
  expect(await page.evaluate(FONT_LOADED)).toBe(true)
  // V-5: a Telugu page fetches exactly one font file, the Telugu subset
  expect(fonts).toHaveLength(1)
  expect(fonts[0]).toMatch(/noto-sans-telugu-telugu-wght-normal/)
  expect(await page.evaluate(FITS)).toBe('ok')
  expect(await page.evaluate(NO_OVERLAP)).toBe('ok')
  await shot(page, 'home', info.project.name)

  // the language button stays whole and clear of the bell row's edges
  const button = page.getByRole('button', { name: /తెలుగు/ })
  const box = await button.boundingBox()
  expect(box).not.toBeNull()
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(info.project.use.viewport?.width ?? 9999)
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)

  await button.click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  const m = await menu.boundingBox()
  expect((m?.x ?? -1) >= 0 && (m?.x ?? 0) + (m?.width ?? 0) <= (page.viewportSize()?.width ?? 0)).toBe(true)
  await shot(page, 'picker', info.project.name)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  await page.getByRole('link', { name: te('nav.me') }).click()
  await expect(page.getByRole('radiogroup', { name: te('lang.rowLabel') })).toBeVisible()
  expect(await page.evaluate(FITS)).toBe('ok')
  await shot(page, 'me', info.project.name)
  // no console errors or warnings in Telugu, signed out (standard UI check)
  expect(problems).toEqual([])
})

test('AC-5: the open-now badge, hours and offer countdown read in Telugu with the digits 0–9', async ({
  page,
}) => {
  await page.goto('/')
  const hours = page.getByRole('region', { name: te('home.hours.title') })
  await expect(hours).toBeVisible()
  const text = (await page.locator('main').textContent()) ?? ''
  expect(text).not.toMatch(TELUGU_DIGITS)
  expect(text).toMatch(/[0-9]/)
  expect(await hours.textContent()).not.toMatch(/Monday|Closed/)
  // the countdown of the seeded offer
  await expect(page.getByText(/ముగుస్తుంది/).first()).toBeVisible()
})
