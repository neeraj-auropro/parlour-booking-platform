// CX-001 end to end on the emulators (seeded settings/parlour: name "Parlour", area "Sample Area, Hyderabad",
// WhatsApp +91 90000 00000, Tuesday closed, Sunday 09:00–14:00, break 13:30–14:30).
import { expect, test } from '@playwright/test'
import { seesTheHomePage } from './support'

test('AC-1: shows the parlour name, hero image, Book now, timings, location and call buttons', async ({
  page,
}) => {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  await page.goto('/')
  await seesTheHomePage(page)
  // Nothing scrolls sideways at phone width.
  expect(await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true)
  await page.getByRole('link', { name: 'Book now' }).click()
  await expect(page).toHaveURL(/\/menu$/)
  expect(problems).toEqual([])
})

test('V-1: skeletons show while the parlour details load; the page is never blank', async ({ page }) => {
  // Records whether the page ever showed its main area without Book now (a blank or half-drawn first paint).
  await page.addInitScript(`
    window.blankSeen = false
    new MutationObserver(() => {
      const main = document.querySelector('main')
      if (main && !Array.from(main.querySelectorAll('a')).some((a) => a.textContent === 'Book now'))
        window.blankSeen = true
    }).observe(document, { childList: true, subtree: true })
  `)
  let release: () => void = () => undefined
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/documents/settings/parlour?*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Book now' })).toBeVisible()
  await expect(page.getByRole('status', { name: /Loading/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call the parlour' })).toHaveCount(0)
  const book = page.getByRole('link', { name: 'Book now' })
  const before = await book.boundingBox()
  release()
  await seesTheHomePage(page)
  // No layout shift: the hero and Book now stay exactly where they were drawn.
  expect(await book.boundingBox()).toEqual(before)
  await expect(page.getByRole('status', { name: /Loading/ })).toHaveCount(0)
  expect(await page.evaluate<boolean>('window.blankSeen')).toBe(false)
})
