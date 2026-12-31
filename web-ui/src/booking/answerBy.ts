import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Language } from '../i18n/languages'

const ZONE = 'Asia/Kolkata'

/**
 * "Mon 14 Dec, 2:00 PM" in India's time: when a request made at `createdAt` is answered by. The `en-CA`/`en-GB`
 * locales only read the date and time as machine values; `lang` formats them (owner screens: English, LNG-003).
 */
export function answerBy(createdAt: Date, hours: number, lang: Language = 'en'): string {
  const at = new Date(createdAt.getTime() + hours * 3_600_000)
  const date = at.toLocaleDateString('en-CA', { timeZone: ZONE })
  const time = at.toLocaleTimeString('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const fmt = formatter(lang)
  return translate(lang, 'status.answerByWhen', { date: fmt.date(date), time: fmt.time(time) })
}
