import { describe, expect, it } from 'vitest'
import { chooseLanguage, readStored, store } from './choose'
import { isLanguage, LANG_KEY } from './languages'

function memory(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v
    },
  }
}
const throwing = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
}

describe('language choice (LNG-001)', () => {
  it('AC-1: the first language the browser asks for that the app has, else English', () => {
    expect(chooseLanguage({ browser: ['te-IN', 'en'] })).toBe('te')
    expect(chooseLanguage({ browser: ['en-IN', 'te'] })).toBe('en')
    expect(chooseLanguage({ browser: ['hi-IN', 'fr'] })).toBe('en')
    expect(chooseLanguage({ browser: ['TE'] })).toBe('te')
    expect(chooseLanguage({ browser: [] })).toBe('en')
    expect(chooseLanguage({})).toBe('en')
  })

  it('AC-3: the choice saved on this phone beats the browser', () => {
    expect(chooseLanguage({ stored: 'te', browser: ['en-IN'] })).toBe('te')
    expect(chooseLanguage({ stored: 'en', browser: ['te-IN'] })).toBe('en')
  })

  it('V-2: her record, then this phone, then the browser, then English; anything else is ignored', () => {
    expect(chooseLanguage({ record: 'te', stored: 'en', browser: ['en'] })).toBe('te')
    expect(chooseLanguage({ record: 'en', stored: 'te', browser: ['te'] })).toBe('en')
    for (const bad of ['hi', 'fr', '', 42, null, 'EN', undefined]) {
      expect(chooseLanguage({ record: bad, stored: bad, browser: ['te'] })).toBe('te')
      expect(chooseLanguage({ record: bad, stored: bad })).toBe('en')
    }
    expect(isLanguage('te')).toBe(true)
    expect(isLanguage('hi')).toBe(false)
  })

  it('V-2: the phone choice is read and saved under parlour-lang, and a storage that throws never breaks the app', () => {
    expect(LANG_KEY).toBe('parlour-lang')
    const s = memory()
    expect(readStored(s)).toBeNull()
    store('te', s)
    expect(s.data['parlour-lang']).toBe('te')
    expect(readStored(s)).toBe('te')
    expect(readStored(memory({ 'parlour-lang': 'hi' }))).toBeNull()
    expect(readStored(throwing)).toBeNull()
    expect(() => {
      store('te', throwing)
    }).not.toThrow()
    expect(readStored(undefined)).toBeNull()
  })
})
