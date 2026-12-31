import { describe, expect, it } from 'vitest'
import { translateFrom } from './translate'

const cat = {
  en: {
    'home.hello': 'Hello {name}',
    'home.left_one': '{count} day left',
    'home.left_other': '{count} days left',
    'home.onlyEnglish': 'Only English',
  },
  te: {
    'home.hello': 'నమస్తే {name}',
    'home.left_one': '{count} రోజు మిగిలింది',
    'home.left_other': '{count} రోజులు మిగిలాయి',
    'home.onlyEnglish': '',
  },
}

describe('translate (LNG-001)', () => {
  it('V-1: placeholders are filled in either language', () => {
    expect(translateFrom(cat, 'en', 'home.hello', { name: 'Asha' })).toBe('Hello Asha')
    expect(translateFrom(cat, 'te', 'home.hello', { name: 'Asha' })).toBe('నమస్తే Asha')
  })

  it('V-1: count picks the one or other form', () => {
    expect(translateFrom(cat, 'en', 'home.left', { count: 1 })).toBe('1 day left')
    expect(translateFrom(cat, 'en', 'home.left', { count: 3 })).toBe('3 days left')
    expect(translateFrom(cat, 'te', 'home.left', { count: 1 })).toBe('1 రోజు మిగిలింది')
    expect(translateFrom(cat, 'te', 'home.left', { count: 3 })).toBe('3 రోజులు మిగిలాయి')
    // a key with no plural forms still fills {count}
    expect(translateFrom(cat, 'en', 'home.hello', { count: 2, name: 'Asha' })).toBe('Hello Asha')
  })

  it('V-1: a missing or empty translation falls back to English, never to an empty string or the key', () => {
    expect(translateFrom(cat, 'te', 'home.onlyEnglish')).toBe('Only English')
    const out = translateFrom(cat, 'te', 'home.nothing')
    expect(out).not.toBe('')
    expect(out).not.toBe('home.nothing')
  })
})
