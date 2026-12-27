// node scripts/make-icons.mjs — renders the app icons (CX-013) from scripts/icon.svg with Playwright's Chromium
// (already a dev dependency; no image tools needed). Re-run when the parlour's real logo replaces icon.svg.
// Writes public/icons/: icon-192.png, icon-512.png, maskable-512.png (full-bleed, safe zone respected by the SVG)
// and apple-touch-icon.png (180, as iPhone's home screen expects).
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const svg = readFileSync(path.join(WEB, 'scripts', 'icon.svg'), 'utf8')
const out = path.join(WEB, 'public', 'icons')
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
try {
  for (const [name, size] of [
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['maskable-512.png', 512],
    ['apple-touch-icon.png', 180],
  ]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(
      `<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
    )
    await page.screenshot({ path: path.join(out, name), clip: { x: 0, y: 0, width: size, height: size } })
    await page.close()
    console.log(`wrote public/icons/${name} (${size}x${size})`)
  }
} finally {
  await browser.close()
}
