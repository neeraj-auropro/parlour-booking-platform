import { describe, expect, it } from 'vitest'
import { AREAS, translate } from './catalogue'

const KEY = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){1,3}(_one|_other)?$/
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
const FIRST: Record<string, (key: string) => boolean> = {
  shared: (k) => /^(common|error|lang|nav|a11y)\./.test(k),
  customer: (k) => !/^(common|error|lang|nav|a11y|owner|msg)\./.test(k),
  owner: (k) => k.startsWith('owner.'),
  messages: (k) => k.startsWith('msg.'),
}

describe('message catalogue (LNG-001 V-1)', () => {
  it('V-1: every area has its English and Telugu files', () => {
    expect(Object.keys(AREAS).sort()).toEqual(['customer', 'messages', 'owner', 'shared'])
  })

  for (const [area, { en, te }] of Object.entries(AREAS)) {
    it(`V-1: ${area}: every English key has a Telugu text that is not empty, and Telugu has no extra key`, () => {
      expect(Object.keys(te).sort()).toEqual(Object.keys(en).sort())
      for (const [key, text] of Object.entries(te)) expect(text.trim(), key).not.toBe('')
      for (const [key, text] of Object.entries(en)) expect(text.trim(), key).not.toBe('')
    })

    it(`V-1: ${area}: the same {placeholders} in both languages, plural pairs complete, key names as agreed`, () => {
      const enTexts: Record<string, string> = en
      const teTexts: Record<string, string> = te
      for (const key of Object.keys(en)) {
        expect(placeholders(teTexts[key]), key).toEqual(placeholders(enTexts[key]))
        expect(key, key).toMatch(KEY)
        expect(FIRST[area](key), `${key} belongs in another area`).toBe(true)
        const plural = /^(.*)_(one|other)$/.exec(key)
        if (plural) {
          expect(enTexts, key).toHaveProperty([`${plural[1]}_one`])
          expect(enTexts, key).toHaveProperty([`${plural[1]}_other`])
          expect(enTexts[key], key).toContain('{count}')
        }
      }
    })
  }

  it('V-1: a key is used by one area only', () => {
    const all = Object.values(AREAS).flatMap(({ en }) => Object.keys(en))
    expect(all.length).toBe(new Set(all).size)
  })

  it('V-1: translate reads the merged catalogue and picks plural forms', () => {
    expect(translate('en', 'home.bookNow')).toBe('Book now')
    expect(translate('te', 'home.bookNow')).not.toBe('Book now')
    expect(translate('en', 'home.offers.days', { count: 2 })).toBe('2 days')
    expect(translate('en', 'home.open.opensAt', { time: '10:00 AM' })).toBe('Opens at 10:00 AM')
  })
})
