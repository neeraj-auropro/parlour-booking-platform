// FND (routing): a lazy page opened straight from its URL (a shared link, a reload) opens with no React Router
// "No `HydrateFallback`" warning. (The loading state it draws meanwhile is proved in src/app/hydrate.test.tsx.)
import { expect, test } from '@playwright/test'

for (const [path, heading] of [
  ['/gallery', 'Gallery'],
  ['/menu', 'Services & prices'],
] as const) {
  test(`opening ${path} from its URL shows the page with no hydrate-fallback warning`, async ({ page }) => {
    const warnings: string[] = []
    page.on('console', (m) => {
      if (m.text().includes('HydrateFallback')) warnings.push(m.text())
    })
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    expect(warnings).toEqual([])
  })
}
