import { describe, expect, it } from 'vitest'
import { statusChip, statusSteps } from './statusSteps'

const states = (status: string) => statusSteps(status, 'Parlour').map((s) => `${s.label}:${s.state}`)

describe('booking status steps (CX-009)', () => {
  it('AC-1: the chip names every status with the prototype colours', () => {
    expect(statusChip('requested')).toEqual({ label: 'Requested', tone: 'warn' })
    expect(statusChip('suggested')).toEqual({ label: 'Suggested', tone: 'info' })
    expect(statusChip('confirmed')).toEqual({ label: 'Confirmed', tone: 'ok' })
    expect(statusChip('done')).toEqual({ label: 'Done', tone: 'ok' })
    expect(statusChip('declined')).toEqual({ label: 'Declined', tone: 'bad' })
    expect(statusChip('expired')).toEqual({ label: 'Expired', tone: 'bad' })
    expect(statusChip('cancelled')).toEqual({ label: 'Cancelled', tone: 'bad' })
    expect(statusChip('no-show')).toEqual({ label: 'No-show', tone: 'bad' })
    expect(statusChip('weird')).toEqual({ label: 'Unknown', tone: 'neutral' })
  })

  it('AC-1: the timeline marks what is done, where it stands now, and what is still to come', () => {
    expect(states('requested')).toEqual([
      'Requested:done',
      'Waiting for Parlour:now',
      'Confirmed:todo',
      'Visit:todo',
    ])
    expect(states('suggested')).toEqual([
      'Requested:done',
      'Parlour suggested another time:now',
      'Confirmed:todo',
      'Visit:todo',
    ])
    expect(states('confirmed')).toEqual([
      'Requested:done',
      'Parlour answered:done',
      'Confirmed:now',
      'Visit:todo',
    ])
    expect(states('done')).toEqual([
      'Requested:done',
      'Parlour answered:done',
      'Confirmed:done',
      'Visited:now',
    ])
  })

  it('AC-1: a booking that ended early ends the timeline with how it ended', () => {
    expect(states('declined')).toEqual(['Requested:done', 'Declined by Parlour:now'])
    expect(states('expired')).toEqual(['Requested:done', 'Not answered in time:now'])
    expect(states('cancelled')).toEqual(['Requested:done', 'Cancelled:now'])
    expect(states('no-show')).toEqual(['Requested:done', 'Confirmed:done', 'Missed:now'])
  })
})

describe('booking status steps without a parlour name (CX-009)', () => {
  it('AC-1: each step starts with a capital letter, so "the parlour" reads as a sentence', () => {
    expect(statusSteps('suggested', 'the parlour')[1].label).toBe('The parlour suggested another time')
    expect(statusSteps('confirmed', 'the parlour')[1].label).toBe('The parlour answered')
    expect(statusSteps('requested', 'the parlour')[1].label).toBe('Waiting for the parlour')
    expect(statusSteps('declined', 'the parlour')[1].label).toBe('Declined by the parlour')
  })
})
