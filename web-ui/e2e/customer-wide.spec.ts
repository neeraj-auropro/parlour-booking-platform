// ADM-006 V-2: the owner's wide layout does not change customer screens. At tablet and laptop width they keep the
// phone column and the bottom tab bar, and no wide-screen class reaches them. (The before and after pictures are in
// the review; pixel baselines would differ between Windows and CI's Linux, so this checks the boxes instead.)
import { expect, test } from '@playwright/test'

for (const path of ['/', '/menu', '/gallery', '/bookings', '/me']) {
  test(`V-2: ${path} keeps the phone column and the bottom tab bar on a wide screen`, async ({ page }) => {
    const vp = page.viewportSize() ?? { width: 0, height: 0 }
    await page.goto(path)
    const main = page.getByRole('main')
    await expect(main).toBeVisible()
    const m = await main.boundingBox()
    expect(m?.width ?? 999).toBeLessThanOrEqual(400)
    const left = m?.x ?? 0
    const right = vp.width - (left + (m?.width ?? 0))
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2)
    const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
    expect((nav?.y ?? 0) + (nav?.height ?? 0)).toBeGreaterThanOrEqual(vp.height - 1)
    expect(
      await page.evaluate<boolean>(
        'document.documentElement.scrollWidth <= document.documentElement.clientWidth',
      ),
    ).toBe(true)
    expect(await page.evaluate<number>(`document.querySelectorAll('[class*="wide:"]').length`)).toBe(0)
    // V-2's before and after pictures for the review (only when asked: SHOT_DIR, never in CI)
    const dir = process.env.SHOT_DIR
    if (dir) {
      await page.waitForTimeout(2000) // let the data arrive
      const name = path === '/' ? 'home' : path.slice(1)
      await page.screenshot({ path: `${dir}/customer-${name}-${String(vp.width)}.png`, fullPage: true })
    }
  })
}
