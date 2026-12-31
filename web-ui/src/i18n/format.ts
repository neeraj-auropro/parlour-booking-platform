import type { Day } from '../booking/slots'
import { LOCALE, type Language } from './languages'

/** Formats for one language. Inputs are parlour (Asia/Kolkata) values: dates `YYYY-MM-DD`, times `HH:MM`. */
export interface Formatter {
  /** whole rupees: "₹1,500", Indian grouping "₹1,00,000" */
  money: (rupees: number) => string
  number: (n: number) => string
  /** "Sun 20 Dec" */
  date: (date: string) => string
  /** "4:45 PM" */
  time: (hhmm: string) => string
  /** "Monday" */
  weekday: (day: Day) => string
}

const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const EN_DAY_NAMES: Record<Day, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}
// 1 January 2024 was a Monday: each day key as a date, to ask Intl for its name
const DAY_OF_JAN_2024: Record<Day, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 }

/** A calendar day as a UTC instant, formatted in UTC: the phone's time zone can never move the day. */
function utcDay(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const utcTime = (hhmm: string) =>
  new Date(Date.UTC(1970, 0, 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))))

/** Exactly what the app showed before LNG-001. */
const english: Formatter = {
  money: (n) => `₹${n.toLocaleString('en-IN')}`,
  number: (n) => n.toLocaleString('en-IN'),
  date: (date) => {
    const d = utcDay(date)
    return `${EN_WEEKDAYS[d.getUTCDay()]} ${String(d.getUTCDate())} ${EN_MONTHS[d.getUTCMonth()]}`
  },
  time: (hhmm) => {
    const h = Number(hhmm.slice(0, 2))
    return `${String(h % 12 || 12)}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`
  },
  weekday: (day) => EN_DAY_NAMES[day],
}

function fromIntl(lang: Language): Formatter {
  const locale = LOCALE[lang]
  const latn = { numberingSystem: 'latn', timeZone: 'UTC' } as const
  const number = new Intl.NumberFormat(locale, { numberingSystem: 'latn' })
  const date = new Intl.DateTimeFormat(locale, { ...latn, weekday: 'short', day: 'numeric', month: 'short' })
  const time = new Intl.DateTimeFormat(locale, { ...latn, hour: 'numeric', minute: '2-digit', hour12: true })
  const weekday = new Intl.DateTimeFormat(locale, { ...latn, weekday: 'long' })
  return {
    money: (n) => `₹${number.format(n)}`,
    number: (n) => number.format(n),
    date: (d) => date.format(utcDay(d)),
    time: (hhmm) => time.format(utcTime(hhmm)),
    weekday: (day) => weekday.format(new Date(Date.UTC(2024, 0, DAY_OF_JAN_2024[day]))),
  }
}

const cache = new Map<Language, Formatter>([['en', english]])

/** The formatter for `lang`: English exactly as before; Telugu from Intl `te-IN` with the digits 0–9 (C-082). */
export function formatter(lang: Language): Formatter {
  let f = cache.get(lang)
  if (!f) {
    f = fromIntl(lang)
    cache.set(lang, f)
  }
  return f
}
