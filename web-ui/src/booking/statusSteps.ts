/** CX-009: how her booking's status is shown — the chip (prototype `statusChip`) and the timeline. */

export type Tone = 'ok' | 'warn' | 'info' | 'bad' | 'neutral'

const CHIPS: Record<string, { label: string; tone: Tone }> = {
  requested: { label: 'Requested', tone: 'warn' },
  suggested: { label: 'Suggested', tone: 'info' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  done: { label: 'Done', tone: 'ok' },
  declined: { label: 'Declined', tone: 'bad' },
  expired: { label: 'Expired', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  'no-show': { label: 'No-show', tone: 'bad' },
}

/** The chip's colours per tone (prototype `.chip.ok` / `.warn` / `.info` / `.bad`); shared by CX-009 and CX-010. */
export const CHIP_TONE: Record<Tone, string> = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  bad: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-ink',
}

export function statusChip(status: string): { label: string; tone: Tone } {
  return CHIPS[status] ?? { label: 'Unknown', tone: 'neutral' }
}

export type StepState = 'done' | 'now' | 'todo'
export interface Step {
  label: string
  state: StepState
}

// Labels start with a capital, so a name like "the parlour" (no name set yet) still reads as a sentence.
const steps = (...s: [string, StepState][]): Step[] =>
  s.map(([label, state]) => ({ label: label.charAt(0).toUpperCase() + label.slice(1), state }))

/** Where her booking stands: what is done, where it is now, and what is still to come. */
export function statusSteps(status: string, parlour: string): Step[] {
  switch (status) {
    case 'requested':
      return steps(
        ['Requested', 'done'],
        [`Waiting for ${parlour}`, 'now'],
        ['Confirmed', 'todo'],
        ['Visit', 'todo'],
      )
    case 'suggested':
      return steps(
        ['Requested', 'done'],
        [`${parlour} suggested another time`, 'now'],
        ['Confirmed', 'todo'],
        ['Visit', 'todo'],
      )
    case 'confirmed':
      return steps(
        ['Requested', 'done'],
        [`${parlour} answered`, 'done'],
        ['Confirmed', 'now'],
        ['Visit', 'todo'],
      )
    case 'done':
      return steps(
        ['Requested', 'done'],
        [`${parlour} answered`, 'done'],
        ['Confirmed', 'done'],
        ['Visited', 'now'],
      )
    case 'declined':
      return steps(['Requested', 'done'], [`Declined by ${parlour}`, 'now'])
    case 'expired':
      return steps(['Requested', 'done'], ['Not answered in time', 'now'])
    case 'cancelled':
      return steps(['Requested', 'done'], ['Cancelled', 'now'])
    case 'no-show':
      return steps(['Requested', 'done'], ['Confirmed', 'done'], ['Missed', 'now'])
    default:
      return steps(['Requested', 'done'])
  }
}
