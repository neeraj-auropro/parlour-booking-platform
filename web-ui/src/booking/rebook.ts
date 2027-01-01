// CX-011 "Book again": a past booking's services and packages, kept only where she can still book them today.
import { translate } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'
import { selectionTotals, type MenuData, type SelectedItem, type Selection } from './selection'

/**
 * The selection to start a new booking from `items` (a past booking), checked against today's menu with the same
 * rule the menu uses (`selectionTotals`: visible services in a live category; packages customers may see). Only
 * ids are kept, so names, prices and times come from today's menu. `left` names, as she booked them, what is no
 * longer offered, so nothing is dropped silently (V-1).
 */
export function rebookSelection(
  items: SelectedItem[],
  menu: MenuData,
): { selection: Selection; left: string[] } {
  const bookable = (i: SelectedItem) =>
    selectionTotals(
      { services: i.kind === 'service' ? [i.id] : [], packages: i.kind === 'package' ? [i.id] : [] },
      menu,
    ).items.length > 0
  // The menu's own rule keeps only what she can book today, and counts a service already inside a kept package
  // once (C-034).
  const { kept: selection } = selectionTotals(
    {
      services: items.filter((i) => i.kind === 'service').map((i) => i.id),
      packages: items.filter((i) => i.kind === 'package').map((i) => i.id),
    },
    menu,
  )
  return { selection, left: items.filter((i) => !bookable(i)).map((i) => i.name) }
}

/** Pick a time reads this from the route state and names what was left out (CX-011 V-1). */
export interface RebookState {
  left: string[]
}

/** "Fruit facial is no longer offered, so it isn't included." — the menu's own wording (BKG-001). Names as typed. */
export function leftOutNote(left: string[], lang: Language = 'en'): string {
  // one name or several (not a plural rule: the sentence has no number in it)
  return translate(lang, left.length > 1 ? 'rebook.leftOutMany' : 'rebook.leftOutOne', {
    services: left.join(', '),
  })
}
