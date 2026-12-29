import { createContext } from 'react'
import type { AnswerMeta } from '../firebase/serverAnswer'
import type { Held, ParlourSettings } from './availability'
import type { Block } from './blocks'
import type { MenuData } from './selection'

/** Everything the time picker needs except holds, live (BKG-002). */
export interface SlotData {
  settings: ParlourSettings
  blocks: Block[]
  menu: MenuData
}

/** Tests use an in-memory store; Firebase implements it. */
export interface SlotStore {
  /** The current instant (the phone's clock: display only; BKG-003's rules decide with the server's). */
  now: () => Date
  /** `fromCache`: (part of) the answer came from the phone's cache — an empty part is not an answer yet (CX-013). */
  watch: (cb: (data: SlotData, meta?: AnswerMeta) => void, onError: () => void) => () => void
  /** Live holds for one parlour date; `{}` when the day has none (or, `fromCache`, none kept on this phone). */
  watchHeld: (date: string, cb: (held: Held, meta?: AnswerMeta) => void, onError: () => void) => () => void
}

export const SlotStoreContext = createContext<SlotStore | null>(null)

/**
 * What the phone's empty cache looks like: no hours (a missing settings document reads as closed every day), no
 * blocks, or no menu. From the cache that is not an answer — times could show as free, or the day as closed (CX-013).
 */
export function mayBeEmptyCache(d: SlotData) {
  return (
    !d.blocks.length ||
    Object.values(d.settings.hours).every((h) => !h) ||
    (!d.menu.services.length && !d.menu.packages.length)
  )
}

const KEY = 'parlour.slot'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** The chosen date and start time, kept for the next booking steps; null if none (or storage is blocked). */
export function readSlot(): { date: string; time: string } | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return null
    const { date, time } = raw as { date?: unknown; time?: unknown }
    return typeof date === 'string' && DATE.test(date) && typeof time === 'string' && HHMM.test(time)
      ? { date, time }
      : null
  } catch {
    return null
  }
}

export function writeSlot(slot: { date: string; time: string } | null): void {
  try {
    if (slot) sessionStorage.setItem(KEY, JSON.stringify(slot))
    else sessionStorage.removeItem(KEY)
  } catch {
    // storage blocked: the choice still works on this screen
  }
}
