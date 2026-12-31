// CX-003: whether the parlour is open now, from the weekly hours (SET-006), the daily break (SET-007) and
// blocked dates and times (SET-008, taken from blocks.ts as C-032 requires). All in the parlour's time.
import { dayClosure, timeClosures, type Block } from '../booking/blocks'
import { dayOf, parlourDate, PARLOUR_TIME_ZONE, type Break, type WeekHours } from '../booking/slots'
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Language } from '../i18n/languages'

export type OpenStatus =
  { kind: 'open'; until: string; closing: boolean } | { kind: 'opens'; at: string } | { kind: 'closed' }

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const toHHMM = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** Minutes since midnight in the parlour at this instant, whatever zone the phone is set to. */
function parlourMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PARLOUR_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  return get('hour') * 60 + get('minute')
}

/**
 * Open now (and until when), opening later today, or closed for the rest of today (C-064). Open periods are the
 * day's hours minus the break and any blocked times; a whole-day block or a weekly off closes the day.
 */
export function openStatus(
  now: Date,
  hours: WeekHours,
  breaks: readonly Break[],
  blocks: readonly Block[],
): OpenStatus {
  const date = parlourDate(now)
  const day = hours[dayOf(date)]
  if (!day || !HHMM.test(day.open) || !HHMM.test(day.close) || dayClosure(date, blocks))
    return { kind: 'closed' }
  const close = toMinutes(day.close)
  const gaps = [...breaks, ...timeClosures(date, blocks)]
    .filter((g) => HHMM.test(g.start) && HHMM.test(g.end) && g.start < g.end)
    .map((g) => ({ start: toMinutes(g.start), end: toMinutes(g.end) }))
    .sort((a, b) => a.start - b.start)
  // The open periods of the day, in order.
  const periods: { start: number; end: number }[] = []
  let from = toMinutes(day.open)
  for (const g of gaps) {
    if (g.end <= from) continue
    if (g.start >= close) break
    if (g.start > from) periods.push({ start: from, end: g.start })
    from = g.end // gaps are sorted by start and those ending by `from` were skipped, so this only moves forward
  }
  if (from < close) periods.push({ start: from, end: close })

  const m = parlourMinutes(now)
  const current = periods.find((p) => p.start <= m && m < p.end)
  // "closes" when nothing opens again later today (closing time, or a block that runs to it); "until" otherwise.
  if (current)
    return { kind: 'open', until: toHHMM(current.end), closing: current === periods[periods.length - 1] }
  const next = periods.find((p) => p.start > m)
  return next ? { kind: 'opens', at: toHHMM(next.start) } : { kind: 'closed' }
}

/**
 * What the badge says: "Open now · closes 8:00 PM", "Open now · until 1:30 PM", "Opens at 10:00 AM", "Closed today";
 * in Telugu with the digits 0–9 (LNG-001 AC-5).
 */
export function statusLabel(s: OpenStatus, lang: Language = 'en'): string {
  const time = formatter(lang).time
  if (s.kind === 'open')
    return translate(lang, s.closing ? 'home.open.closes' : 'home.open.until', { time: time(s.until) })
  if (s.kind === 'opens') return translate(lang, 'home.open.opensAt', { time: time(s.at) })
  return translate(lang, 'home.open.closedToday')
}
