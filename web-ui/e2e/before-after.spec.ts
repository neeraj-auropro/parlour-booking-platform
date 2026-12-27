// CX-006 end to end at phone sizes: the before/after handle stays under the finger through a drag (mouse and, on
// Android, a real touch), and it works by keyboard.
import { expect, test, type Page } from '@playwright/test'

const slider = (page: Page) => page.getByRole('slider').first()

/** Where the handle line is, in page pixels, and the right edge of the visible "before" photo. */
const positions = (page: Page) =>
  page.evaluate<{ handle: number; clipEdge: number; transition: string }>(`(() => {
    const card = document.querySelector('[data-testid="compare-area"]')
    const handle = card.querySelector('[data-testid="handle"]').getBoundingClientRect()
    const layer = card.querySelector('[data-testid="before-layer"]')
    const box = layer.getBoundingClientRect()
    const right = parseFloat(getComputedStyle(layer).clipPath.match(/inset\\(0(?:px)? ([\\d.]+)%/)[1])
    return { handle: handle.left + handle.width / 2, clipEdge: box.right - (box.width * right) / 100,
             transition: getComputedStyle(card.querySelector('[data-testid="handle"]')).transitionDuration }
  })()`)

test('AC-1: dragging the handle moves the comparison with the finger, and it works by keyboard too', async ({
  page,
  browserName,
}) => {
  await page.goto('/gallery')
  await page
    .getByRole('group', { name: 'Categories' })
    .getByRole('button', { name: 'Before / after' })
    .click()
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '50')
  await page.getByTestId('compare-area').first().scrollIntoViewIfNeeded()
  const box = await page.getByTestId('compare-area').first().boundingBox()
  if (!box) throw new Error('no card')
  const y = box.y + box.height / 2

  // Mouse (pen and desktop): press at 30 %, drag in small steps to 80 % and back — the line is under the pointer at
  // every step, the clipped "before" edge with it, and nothing animates.
  await page.mouse.move(box.x + box.width * 0.3, y)
  await page.mouse.down()
  for (const f of [0.3, 0.42, 0.55, 0.68, 0.8, 0.6, 0.12]) {
    const x = box.x + box.width * f
    await page.mouse.move(x, y, { steps: 3 })
    // Browsers deliver pointer moves on the next frame, so give this move up to 1 s to land before measuring (a
    // handle that lags longer fails).
    await expect
      .poll(async () => Math.abs((await positions(page)).handle - x), {
        message: `handle at ${String(f)}`,
        timeout: 1000,
      })
      .toBeLessThanOrEqual(2)
    const at = await positions(page)
    expect(Math.abs(at.clipEdge - x), `clip at ${String(f)}`).toBeLessThanOrEqual(2)
    expect(at.transition).toBe('0s')
    await expect(slider(page)).toHaveAttribute('aria-valuenow', String(Math.round(f * 100)))
  }
  await page.mouse.up()

  // A real finger on Android Chrome: touch events through the browser, with vertical scrolling left alone.
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', f: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width * f, y }],
      })
    await touch('touchStart', 0.25)
    for (const f of [0.35, 0.5, 0.7, 0.9]) {
      await touch('touchMove', f)
      await expect
        .poll(async () => Math.abs((await positions(page)).handle - (box.x + box.width * f)), {
          message: `touch at ${String(f)}`,
          timeout: 1000,
        })
        .toBeLessThanOrEqual(2)
    }
    await touch('touchEnd', 0)
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '90')
  }

  // Keyboard: Tab reaches the handle; arrows move it by 5, Home and End to the ends.
  await slider(page).focus()
  await page.keyboard.press('Home')
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '10')
  await expect(slider(page)).toHaveAttribute('aria-valuetext', '10% before')
  await expect
    .poll(async () => Math.abs((await positions(page)).handle - (box.x + box.width * 0.1)))
    .toBeLessThanOrEqual(2)
  await page.keyboard.press('End')
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '100')
  // At the end the grip (and its focus ring) stays inside the photo.
  const grip = await slider(page).boundingBox()
  const card = await page.getByTestId('compare-area').first().boundingBox()
  if (!grip || !card) throw new Error('no grip')
  expect(grip.x + grip.width).toBeLessThanOrEqual(card.x + card.width - 4)
})

test('AC-1: a finger scrolling the page over the photo leaves the handle alone; a tap moves it', async ({
  page,
  browserName,
}) => {
  await page.goto('/gallery')
  await page
    .getByRole('group', { name: 'Categories' })
    .getByRole('button', { name: 'Before / after' })
    .click()
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '50')
  const box = await page.getByTestId('compare-area').first().boundingBox()
  if (!box) throw new Error('no card')

  if (browserName === 'chromium') {
    // A real vertical swipe starting on the photo (Android Chrome): the page scrolls, the handle stays.
    const cdp = await page.context().newCDPSession(page)
    const x = box.x + box.width * 0.3
    const startY = Math.min(box.y + box.height * 0.8, 700)
    const before = await page.evaluate<number>('scrollY')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] })
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + i, y: startY - i * 40 }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.evaluate<number>('scrollY')).toBeGreaterThan(before)
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '50')
  }

  // A tap with a finger (both phones: touch events in Chrome and in iPhone's WebKit) moves the handle there.
  const now = await page.getByTestId('compare-area').first().boundingBox()
  if (!now) throw new Error('no card')
  await page.touchscreen.tap(now.x + now.width * 0.7, now.y + now.height * 0.5)
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '70')
})

test('AC-1: the handle is reached with Tab and shows where focus is', async ({ page }) => {
  await page.goto('/gallery')
  await page
    .getByRole('group', { name: 'Categories' })
    .getByRole('button', { name: 'Before / after' })
    .focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(slider(page)).toBeFocused()
  const outline = await page.evaluate<string>('getComputedStyle(document.activeElement).outlineStyle')
  expect(outline).not.toBe('none')
})
