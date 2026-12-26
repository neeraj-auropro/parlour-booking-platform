import { describe, expect, it } from 'vitest'
import { ownerMessage, type MessageBooking } from './ownerMessage'

const LINK = 'https://parlour.example/booking/b1'
const base: MessageBooking = {
  status: 'confirmed',
  date: '2026-12-16',
  start: '16:00',
  items: [{ name: 'Fruit facial' }, { name: 'Threading' }],
}
const say = (b: Partial<MessageBooking>, name = 'Sneha', parlour = 'Parlour') =>
  ownerMessage({ ...base, ...b }, name, parlour, LINK)
const HI = 'Hello Sneha, this is Parlour.'
const WHEN = 'Wed 16 Dec at 4:00 PM (Fruit facial, Threading)'
const END = `\n\nYour booking: ${LINK}`

describe('the ready WhatsApp message', () => {
  it('AC-1: the ready message matches each booking status', () => {
    expect(say({ status: 'requested' })).toBe(
      `${HI} We have your booking request for ${WHEN}. We'll confirm it shortly.${END}`,
    )
    expect(say({ status: 'suggested', suggested: { date: '2026-12-17', start: '11:30' } })).toBe(
      `${HI} We can't do Wed 16 Dec at 4:00 PM. Could you come on Thu 17 Dec at 11:30 AM instead (Fruit facial, Threading)? Please accept it or choose another time.${END}`,
    )
    expect(say({ status: 'confirmed' })).toBe(
      `${HI} Your booking for ${WHEN} is confirmed. See you then!${END}`,
    )
    expect(say({ status: 'declined', declineReason: 'Fully booked that day' })).toBe(
      `${HI} Sorry, we can't take your booking request for ${WHEN}. Fully booked that day. You're welcome to choose another time.${END}`,
    )
    expect(say({ status: 'declined', declineReason: 'Fully booked that day.' })).toBe(
      `${HI} Sorry, we can't take your booking request for ${WHEN}. Fully booked that day. You're welcome to choose another time.${END}`,
    )
    expect(say({ status: 'declined' })).toBe(
      `${HI} Sorry, we can't take your booking request for ${WHEN}. You're welcome to choose another time.${END}`,
    )
    expect(say({ status: 'cancelled' })).toBe(`${HI} Your booking for ${WHEN} is cancelled.${END}`)
    expect(say({ status: 'expired' })).toBe(
      `${HI} Sorry, we couldn't answer your booking request for ${WHEN} in time. Please choose another time.${END}`,
    )
    expect(say({ status: 'done' })).toBe(
      `${HI} Thank you for visiting us! We hope to see you again soon.${END}`,
    )
    expect(say({ status: 'no-show' })).toBe(
      `${HI} We missed you at your booking for ${WHEN}. Would you like to choose another time?${END}`,
    )
    expect(say({ status: 'something-new' })).toBe(`${HI} About your booking for ${WHEN}.${END}`)
  })

  it('AC-1: a suggestion she never answered expires with its own message (review fix)', () => {
    expect(say({ status: 'expired', suggested: { date: '2026-12-17', start: '11:30' } })).toBe(
      `${HI} The time we suggested, Thu 17 Dec at 11:30 AM (Fruit facial, Threading), has passed without an answer. Please choose another time.${END}`,
    )
  })

  it('a decline reason keeps its own ending punctuation', () => {
    for (const [reason, shown] of [
      ['Could you come later?', 'Could you come later?'],
      ['Fully booked!', 'Fully booked!'],
      ['Closed (wedding)', 'Closed (wedding).'],
      ['  Fully booked...  ', 'Fully booked...'],
    ])
      expect(say({ status: 'declined', declineReason: reason })).toBe(
        `${HI} Sorry, we can't take your booking request for ${WHEN}. ${shown} You're welcome to choose another time.${END}`,
      )
  })

  it('without the parlour name it still reads well', () => {
    expect(say({ status: 'confirmed' }, 'Sneha', '')).toBe(
      `Hello Sneha, this is the parlour. Your booking for ${WHEN} is confirmed. See you then!${END}`,
    )
  })

  it('V-1: messages are built from booking data, symbols kept as they are', () => {
    expect(
      say(
        { status: 'confirmed', items: [{ name: 'Facial + Wax & Thread' }] },
        'Sneha & Co #1 ?x=y+50%',
        'Glow & Go',
      ),
    ).toBe(
      `Hello Sneha & Co #1 ?x=y+50%, this is Glow & Go. Your booking for Wed 16 Dec at 4:00 PM (Facial + Wax & Thread) is confirmed. See you then!${END}`,
    )
  })
})
