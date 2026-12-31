// LNG-002: render a customer screen in Telugu and find any English left in it.
import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { I18nProvider } from '../i18n/I18nProvider'
import type { Language } from '../i18n/languages'

/** `ui` inside the real language provider, starting in `lang` (default Telugu). */
export function renderInLanguage(lang: Language, ui: ReactElement): RenderResult {
  return render(<I18nProvider initial={lang}>{ui}</I18nProvider>)
}

/** Latin words that are fine in Telugu text: brand names and units the app keeps in Latin letters. */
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
]

/**
 * Every visible text node and accessible-name attribute (aria-label, placeholder, title, alt) under `root` that
 * still holds an English word of 3+ letters. `allowed` lists what the owner or a customer typed (C-083), which
 * stays as typed; their words are removed before the check.
 */
export function englishLeft(root: HTMLElement, allowed: readonly string[] = []): string[] {
  const strip = (text: string) => {
    let t = text
    for (const a of [...allowed].sort((x, y) => y.length - x.length)) t = t.split(a).join(' ')
    for (const a of ALWAYS_ALLOWED) t = t.replace(new RegExp(`\\b${a}\\b`, 'g'), ' ')
    return t
  }
  const found: string[] = []
  const check = (text: string | null, where: string) => {
    if (!text) return
    if (/[A-Za-z]{3,}/.test(strip(text))) found.push(`${where}: ${text.trim().slice(0, 80)}`)
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement
    if (parent?.closest('script,style,svg title') && !parent.closest('svg title')) continue
    check(n.textContent, 'text')
  }
  for (const el of root.querySelectorAll('*'))
    for (const attr of ['aria-label', 'placeholder', 'title', 'alt']) check(el.getAttribute(attr), attr)
  return found
}
