// @vitest-environment node
// LNG-001 V-6: the language layout is checked on tablet (768 px) and laptop (1280 px) as well as both phones.
import { describe, expect, it } from 'vitest'
import config from '../../playwright.config'

type Project = NonNullable<typeof config.projects>[number]
const byName = (name: string) => config.projects?.find((p) => p.name === name)
const matches = (p: Project | undefined, file: string) => {
  const m = p?.testMatch
  if (m === undefined) return true
  return (Array.isArray(m) ? m : [m]).some((x) => (x instanceof RegExp ? x.test(file) : file.includes(x)))
}

describe('Playwright projects (LNG-001 V-6)', () => {
  it('V-6: tablet is 768 px and laptop 1280 px wide, and both run the language layout spec', () => {
    expect(byName('tablet')?.use?.viewport?.width).toBe(768)
    expect(byName('laptop')?.use?.viewport?.width).toBe(1280)
    expect(matches(byName('tablet'), 'language-layout.spec.ts')).toBe(true)
    expect(matches(byName('laptop'), 'language-layout.spec.ts')).toBe(true)
    expect(matches(byName('tablet'), 'request-booking.spec.ts')).toBe(false)
  })

  it('V-6: the two phones are unchanged', () => {
    expect(byName('android')?.use?.viewport).toEqual({ width: 360, height: 780 })
    expect(byName('iphone')?.use?.viewport?.width).toBe(390)
  })
})
