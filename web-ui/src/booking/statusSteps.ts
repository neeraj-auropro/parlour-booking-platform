/** CX-009: how her booking's status is shown — the chip (prototype `statusChip`) and the timeline. */
import { translate, type MessageKey } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'

export type Tone = 'ok' | 'warn' | 'info' | 'bad' | 'neutral'

const CHIPS: Record<string, { key: MessageKey; tone: Tone }> = {
  requested: { key: 'status.chip.requested', tone: 'warn' },
  suggested: { key: 'status.chip.suggested', tone: 'info' },
  confirmed: { key: 'status.chip.confirmed', tone: 'ok' },
  done: { key: 'status.chip.done', tone: 'ok' },
  declined: { key: 'status.chip.declined', tone: 'bad' },
  expired: { key: 'status.chip.expired', tone: 'bad' },
  cancelled: { key: 'status.chip.cancelled', tone: 'bad' },
  'no-show': { key: 'status.chip.noShow', tone: 'bad' },
}

/** The chip's colours per tone (prototype `.chip.ok` / `.warn` / `.info` / `.bad`); shared by CX-009 and CX-010. */
export const CHIP_TONE: Record<Tone, string> = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  bad: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-ink',
}

/** The chip's word in `lang` (owner screens call it without one: English until LNG-003). */
export function statusChip(status: string, lang: Language = 'en'): { label: string; tone: Tone } {
  const chip = CHIPS[status] ?? { key: 'status.chip.unknown', tone: 'neutral' }
  return { label: translate(lang, chip.key), tone: chip.tone }
}

export type StepState = 'done' | 'now' | 'todo'
export interface Step {
  label: string
  state: StepState
}

/**
 * Where her booking stands: what is done, where it is now, and what is still to come. `parlour` is the name as the
 * owner typed it (shown as typed, C-083); with no name set yet, the steps have their own "the parlour" texts.
 */
export function statusSteps(status: string, parlour: string, lang: Language = 'en'): Step[] {
  const step = (key: MessageKey, state: StepState): Step => ({ label: translate(lang, key), state })
  // a step that names the parlour: its own text when no name is set, so no capital letter is ever added
  const named = (key: MessageKey, noName: MessageKey, state: StepState): Step => ({
    label: parlour ? translate(lang, key, { parlour }) : translate(lang, noName),
    state,
  })
  const requested = step('status.step.requested', 'done')
  switch (status) {
    case 'requested':
      return [
        requested,
        named('status.step.waiting', 'status.step.waitingNoName', 'now'),
        step('status.step.confirmed', 'todo'),
        step('status.step.visit', 'todo'),
      ]
    case 'suggested':
      return [
        requested,
        named('status.step.suggested', 'status.step.suggestedNoName', 'now'),
        step('status.step.confirmed', 'todo'),
        step('status.step.visit', 'todo'),
      ]
    case 'confirmed':
      return [
        requested,
        named('status.step.answered', 'status.step.answeredNoName', 'done'),
        step('status.step.confirmed', 'now'),
        step('status.step.visit', 'todo'),
      ]
    case 'done':
      return [
        requested,
        named('status.step.answered', 'status.step.answeredNoName', 'done'),
        step('status.step.confirmed', 'done'),
        step('status.step.visited', 'now'),
      ]
    case 'declined':
      return [requested, named('status.step.declined', 'status.step.declinedNoName', 'now')]
    case 'expired':
      return [requested, step('status.step.expired', 'now')]
    case 'cancelled':
      return [requested, step('status.step.cancelled', 'now')]
    case 'no-show':
      return [requested, step('status.step.confirmed', 'done'), step('status.step.missed', 'now')]
    default:
      return [requested]
  }
}
