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
    const at = await positions(page)
    expect(Math.abs(at.handle - x), `handle at ${String(f)}`).toBeLessThanOrEqual(2)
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
      const at = await positions(page)
      expect(Math.abs(at.handle - (box.x + box.width * f)), `touch at ${String(f)}`).toBeLessThanOrEqual(2)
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
  const at = await positions(page)
  expect(Math.abs(at.handle - (box.x + box.width * 0.1))).toBeLessThanOrEqual(2)
  await page.keyboard.press('End')
  await expect(slider(page)).toHaveAttribute('aria-valuenow', '100')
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
