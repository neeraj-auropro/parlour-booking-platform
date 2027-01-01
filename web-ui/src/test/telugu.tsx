// LNG-002: render a customer screen in Telugu and find any English left in it.
import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { I18nProvider } from '../i18n/I18nProvider'
import type { Language } from '../i18n/languages'

/** `ui` inside the real language provider, starting in `lang` (default Telugu). */
export function renderInLanguage(lang: Language, ui: ReactElement): RenderResult {
  return render(<I18nProvider initial={lang}>{ui}</I18nProvider>)
}

/**
 * Latin words that are fine in Telugu text: brand names the app keeps in Latin letters, AM/PM (Intl's te-IN time
 * format prints them) and English (the language picker names each language in its own script, on purpose).
 */
const ALWAYS_ALLOWED = [
  'WhatsApp',
  'Google',
  'Maps',
  'Safari',
  'Chrome',
  'iPhone',
  'Android',
  'Gmail',
  'PM',
  'AM',
  'English',
]
/** Accessible names and values that are read out or shown, besides text nodes. */
const ATTRIBUTES = ['aria-label', 'aria-valuetext', 'aria-description', 'placeholder', 'title', 'alt']

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/**
 * `word` as a whole occurrence: no Latin letter or digit right before or after it, so it never erases part of an
 * app word (a Telugu suffix may follow: "PMకి", "iPhoneలో").
 */
const whole = (word: string) => new RegExp(`(?<![A-Za-z0-9])${escape(word)}(?![A-Za-z0-9])`, 'g')

/**
 * Every visible text node, accessible-name attribute (aria-label, aria-valuetext, aria-description, placeholder,
 * title, alt) and button value under `root` that still holds an English word of 2+ letters. `allowed` lists what
 * the owner or a customer typed (C-083), which stays as typed; each is removed only as a whole, exact occurrence.
 */
export function englishLeft(root: HTMLElement, allowed: readonly string[] = []): string[] {
  const patterns = [...[...allowed].sort((x, y) => y.length - x.length), ...ALWAYS_ALLOWED].map(whole)
  const strip = (text: string) => patterns.reduce((t, re) => t.replace(re, ' '), text)
  const found: string[] = []
  const check = (text: string | null, where: string) => {
    if (!text) return
    if (/[A-Za-z]{2,}/.test(strip(text))) found.push(`${where}: ${text.trim().slice(0, 80)}`)
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement?.closest('script,style')) continue
    check(n.textContent, 'text')
  }
  for (const el of root.querySelectorAll('*'))
    for (const attr of ATTRIBUTES) check(el.getAttribute(attr), attr)
  for (const el of root.querySelectorAll('button[value],input[type=button],input[type=submit]'))
    check(el.getAttribute('value') ?? (el as HTMLInputElement).value, 'value')
  return found
}
