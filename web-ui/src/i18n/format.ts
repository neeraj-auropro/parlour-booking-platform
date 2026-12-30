import type { Language } from './languages'

/** Formats for one language. Inputs are parlour (Asia/Kolkata) values: dates `YYYY-MM-DD`, times `HH:MM`. */
export interface Formatter {
  /** whole rupees: "₹1,500", Indian grouping "₹1,00,000" */
  money(rupees: number): string
  number(n: number): string
  /** "Sun 20 Dec" */
  date(date: string): string
  /** "4:45 PM" */
  time(hhmm: string): string
}

export function formatter(lang: Language): Formatter {
  throw new Error('not implemented', { cause: [lang] })
}
