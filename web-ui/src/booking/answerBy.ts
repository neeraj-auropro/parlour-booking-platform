import { timeLabel } from './availability'
import { shortDate } from './blocks'

const ZONE = 'Asia/Kolkata'

/** "Mon 14 Dec, 2:00 PM" in India's time: when a request made at `createdAt` is answered by. */
export function answerBy(createdAt: Date, hours: number): string {
  const at = new Date(createdAt.getTime() + hours * 3_600_000)
  const date = at.toLocaleDateString('en-CA', { timeZone: ZONE })
  const time = at.toLocaleTimeString('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  return `${shortDate(date)}, ${timeLabel(time)}`
}
