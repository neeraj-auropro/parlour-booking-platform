// CX-005 end to end at phone sizes: the gallery loads progressively without shifting, a tap opens a photo full
// screen and it can be swiped (AC-1); the phone downloads compressed files sized for its screen (V-1).
import { readFileSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'

const { photos } = JSON.parse(readFileSync('src/gallery/photos.generated.json', 'utf8')) as {
  photos: { id: string; alt: string }[]
}
const KB = 1024

const grid = (page: Page) => page.getByRole('list', { name: 'Photos' })
const tiles = (page: Page) => grid(page).getByRole('listitem')
const viewer = (page: Page) => page.getByRole('dialog')

/** Boxes of the first `n` tiles, rounded, to compare before and after the photos arrive. */
const boxes = (page: Page, n: number) =>
  page.evaluate<number[][]>(
    `[...document.querySelectorAll('[aria-label="Photos"] > li')].slice(0, ${String(n)}).map((li) => {
       const r = li.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round)
     })`,
  )

/** A horizontal drag across the middle of the viewer with the pointer. */
async function swipe(page: Page, direction: 'left' | 'right') {
  const box = await page.getByTestId('viewer-stage').boundingBox()
  if (!box) throw new Error('no viewer')
  const y = box.y + box.height / 2
  const [from, to] = direction === 'left' ? [0.85, 0.15] : [0.15, 0.85]
  await page.mouse.move(box.x + box.width * from, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * ((from + to) / 2), y, { steps: 4 })
  await page.mouse.move(box.x + box.width * to, y, { steps: 4 })
  await page.mouse.up()
}

test('AC-1: photos load progressively, open full-screen on tap and can be swiped', async ({
  page,
  browserName,
}) => {
  // Hold every gallery image back, as on a slow connection.
  const held: Route[] = []
  let release = false
  await page.route('**/gallery/*.webp', (route) => {
    if (release) return route.continue()
    held.push(route)
    return undefined
  })
  await page.goto('/gallery')
  await expect(page.getByRole('heading', { level: 1, name: 'Gallery' })).toBeVisible()
  await expect(tiles(page)).toHaveCount(photos.length)

  // Progressive: while the files are on their way, each tile already shows its blurred preview in its final place.
  const first = tiles(page).first()
  await expect(first).toHaveAttribute('data-state', 'loading')
  await expect(first.getByTestId('preview')).toBeVisible()
  await expect.poll(() => held.length).toBeGreaterThan(0)
  const before = await boxes(page, 4)

  release = true
  for (const r of held.splice(0)) await r.continue()
  for (let i = 0; i < 4; i++) await expect(tiles(page).nth(i)).toHaveAttribute('data-state', 'loaded')
  expect(await boxes(page, 4)).toEqual(before)
  if (browserName === 'chromium') {
    // Every layout shift so far (buffered), summed; none at all is 0 (the observer never calls back then).
    const shift = await page.evaluate<number>(
      `new Promise((resolve) => {
         let sum = 0
         const o = new PerformanceObserver((list) => {
           for (const e of list.getEntries()) if (!e.hadRecentInput) sum += e.value
         })
         o.observe({ type: 'layout-shift', buffered: true })
         setTimeout(() => { o.disconnect(); resolve(sum) }, 500)
       })`,
    )
    expect(shift).toBeLessThan(0.01)
  }

  // Tap: the photo opens full screen.
  await first.getByRole('button').click()
  await expect(viewer(page)).toHaveAccessibleName(`Photo 1 of ${String(photos.length)}`)
  const vp = page.viewportSize()
  const shown = await viewer(page).getByRole('img', { name: photos[0].alt }).boundingBox()
  if (!vp || !shown) throw new Error('no size')
  expect(Math.round(shown.width) === vp.width || Math.round(shown.height) >= vp.height * 0.6).toBe(true)
  const stage = await page.getByTestId('viewer-stage').boundingBox()
  expect(stage && Math.round(stage.width)).toBe(vp.width)

  // Swipe left: the next photo; swipe right: back.
  await swipe(page, 'left')
  await expect(viewer(page)).toHaveAccessibleName(`Photo 2 of ${String(photos.length)}`)
  await expect(viewer(page).getByRole('img', { name: photos[1].alt })).toBeInViewport()
  await swipe(page, 'right')
  await expect(viewer(page)).toHaveAccessibleName(`Photo 1 of ${String(photos.length)}`)

  // The › and ‹ buttons, tapped.
  await viewer(page).getByRole('button', { name: 'Next photo' }).click()
  await expect(viewer(page)).toHaveAccessibleName(`Photo 2 of ${String(photos.length)}`)
  await viewer(page).getByRole('button', { name: 'Previous photo' }).click()
  await expect(viewer(page)).toHaveAccessibleName(`Photo 1 of ${String(photos.length)}`)

  // A real finger on Android Chrome (touch events, not a mouse).
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y: vp.height / 2 }],
      })
    await touch('touchStart', vp.width * 0.85)
    for (const f of [0.7, 0.5, 0.3, 0.15]) await touch('touchMove', vp.width * f)
    await touch('touchEnd', 0)
    await expect(viewer(page)).toHaveAccessibleName(`Photo 2 of ${String(photos.length)}`)
  }

  const at = browserName === 'chromium' ? 1 : 0
  // The phone's Back closes the viewer and stays on the gallery.
  await page.goBack()
  await expect(viewer(page)).toBeHidden()
  await expect(page).toHaveURL(/\/gallery$/)
  await tiles(page).nth(at).getByRole('button').click()
  await expect(viewer(page)).toBeVisible()

  // Escape closes; she is back on the grid, on the photo she was looking at.
  await page.keyboard.press('Escape')
  await expect(viewer(page)).toBeHidden()
  await expect(tiles(page).nth(at).getByRole('button')).toBeFocused()
})

test('V-1: the phone downloads compressed WebP files sized for its screen, never an original', async ({
  page,
}) => {
  const downloads = new Map<string, number>()
  page.on('response', async (res) => {
    if (res.request().resourceType() !== 'image' || res.url().startsWith('data:')) return
    downloads.set(new URL(res.url()).pathname, (await res.body()).length)
  })
  await page.goto('/gallery')
  for (let i = 0; i < 4; i++) await expect(tiles(page).nth(i)).toHaveAttribute('data-state', 'loaded')

  // Each grid photo: the file chosen is at most about twice what the screen shows, and small.
  const chosen = await page.evaluate<{ natural: number; shown: number; dpr: number; src: string }[]>(
    `[...document.querySelectorAll('[aria-label="Photos"] > li img')].slice(0, 4).map((img) => ({
       natural: img.naturalWidth, shown: img.getBoundingClientRect().width, dpr: devicePixelRatio,
       src: new URL(img.currentSrc).pathname }))`,
  )
  for (const c of chosen) {
    expect(c.src).toMatch(/^\/gallery\/.+\.webp$/)
    expect(c.natural, c.src).toBeLessThanOrEqual(Math.max(720, 2 * c.shown * c.dpr))
    await expect.poll(() => downloads.get(c.src), { message: c.src }).toBeLessThanOrEqual(100 * KB)
  }

  // Full screen: a size for the screen, not the largest file.
  await tiles(page).first().getByRole('button').click()
  await expect(viewer(page).getByRole('img', { name: photos[0].alt })).toBeVisible()
  const CURRENT = `document.querySelector('[role="dialog"] [data-testid="viewer-slide"]:not([aria-hidden]) img')`
  await expect
    .poll(() => page.evaluate<boolean>(`${CURRENT}.complete && ${CURRENT}.naturalWidth > 0`))
    .toBe(true)
  const full = await page.evaluate<{ natural: number; shown: number; dpr: number; src: string }>(
    `({ natural: ${CURRENT}.naturalWidth, shown: innerWidth, dpr: devicePixelRatio,
        src: new URL(${CURRENT}.currentSrc).pathname })`,
  )
  expect(full.natural).toBeLessThanOrEqual(1600)
  expect(full.natural).toBeLessThanOrEqual(Math.max(1080, 2 * full.shown * full.dpr))
  await expect.poll(() => downloads.get(full.src)).toBeLessThanOrEqual(300 * KB)

  // Nothing but the compressed gallery files was downloaded as an image.
  for (const [src, bytes] of downloads) {
    if (!src.startsWith('/gallery/')) continue
    expect(src).toMatch(/\.webp$/)
    expect(bytes, src).toBeLessThanOrEqual(300 * KB)
  }
})
