import { timeLabel } from '../booking/availability'
import { shortDate } from '../booking/blocks'

/** What the owner's ready WhatsApp message needs from a booking (NTF-007). */
export interface MessageBooking {
  status: string
  date: string
  start: string
  items: { name: string }[]
  /** BKG-009: the time the owner suggested instead. */
  suggested?: { date: string; start: string } | null
  /** BKG-008: the short reason she gave when declining. */
  declineReason?: string
}

/**
 * The ready message for the booking's status (C-052): her name, the parlour, the day, time and services, and a link
 * to her booking page. The owner can still change it in WhatsApp before she sends it.
 */
export function ownerMessage(b: MessageBooking, name: string, parlour: string, bookingUrl: string): string {
  const services = b.items.map((i) => i.name).join(', ')
  const at = (date: string, start: string) => `${shortDate(date)} at ${timeLabel(start)}`
  const when = `${at(b.date, b.start)} (${services})`
  // Her reason as she wrote it, with a full stop only when it has no ending of its own.
  const said = b.declineReason?.trim() ?? ''
  const reason = !said || /[.!?]$/.test(said) ? said : `${said}.`
  const body: Record<string, string> = {
    requested: `We have your booking request for ${when}. We'll confirm it shortly.`,
    suggested: b.suggested
      ? `We can't do ${at(b.date, b.start)}. Could you come on ${at(b.suggested.date, b.suggested.start)} instead (${services})? Please accept it or choose another time.`
      : `We have suggested another time for your booking request for ${when}. Please accept it or choose another time.`,
    confirmed: `Your booking for ${when} is confirmed. See you then!`,
    declined: `Sorry, we can't take your booking request for ${when}.${reason ? ` ${reason}` : ''} You're welcome to choose another time.`,
    cancelled: `Your booking for ${when} is cancelled.`,
    // The expiry job (BKG-011) also ends a suggestion she never answered; that one was hers to answer.
    expired: b.suggested
      ? `The time we suggested, ${at(b.suggested.date, b.suggested.start)} (${services}), has passed without an answer. Please choose another time.`
      : `Sorry, we couldn't answer your booking request for ${when} in time. Please choose another time.`,
    done: 'Thank you for visiting us! We hope to see you again soon.',
    'no-show': `We missed you at your booking for ${when}. Would you like to choose another time?`,
  }
  const text = Object.hasOwn(body, b.status) ? body[b.status] : `About your booking for ${when}.`
  return `Hello ${name}, this is ${parlour.trim() || 'the parlour'}. ${text}\n\nYour booking: ${bookingUrl}`
}
