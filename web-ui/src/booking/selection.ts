// What the customer has picked on the menu (BKG-001): service and package ids only. Names, prices and times
// always come from the live menu (V-1), so nothing stale is ever shown or booked. BKG-002/003 read the
// selection with `readSelection` and price it with `selectionTotals`.
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Language } from '../i18n/languages'
import type { Category } from '../owner/categories/categoryStore'
import type { Service } from '../owner/services/serviceStore'
import { bookableServices } from './bookable'
import { formatMinutes, packageView, type Package } from './packages'

export interface Selection {
  services: string[]
  packages: string[]
}
export interface MenuData {
  categories: Category[]
  services: Service[]
  packages: Package[]
}
export interface SelectedItem {
  kind: 'service' | 'package'
  id: string
  name: string
  price: number
  minutes: number
}

/** At most this many services and packages in one booking: the rules' lookup limit (C-037). */
export const MAX_ITEMS = 4
/** What she is told when she tries to pick more than MAX_ITEMS. */
export const fullNote = (lang: Language = 'en') =>
  translate(lang, 'menu.limitReached', { max: formatter(lang).number(MAX_ITEMS) })

const KEY = 'parlour.selection'
const EMPTY: Selection = { services: [], packages: [] }
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** The saved selection; empty when there is none, it is broken, or storage is unavailable. */
export function readSelection(): Selection {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return EMPTY
    const { services, packages } = raw as { services?: unknown; packages?: unknown }
    return { services: ids(services), packages: ids(packages) }
  } catch {
    return EMPTY
  }
}

/** Keeps the selection for the next steps; silently does nothing if storage is unavailable. */
export function writeSelection(s: Selection): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // private mode or storage blocked: the menu still works for this visit
  }
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

/**
 * The selection priced from the current menu: only bookable services (C-023) and packages customers may see
 * (C-027) count. Anything else is dropped: named in `dropped`, or counted in `droppedUnnamed` when it is gone
 * from the menu entirely (no name to show; never a translated stand-in inside a sentence, LNG-002 V-2).
 */
export function selectionTotals(sel: Selection, data: MenuData, lang: Language = 'en') {
  const bookable = new Map(bookableServices(data.services, data.categories).map((s) => [s.id, s]))
  const items: SelectedItem[] = []
  const dropped: string[] = []
  let droppedUnnamed = 0
  const kept: Selection = { services: [], packages: [] }
  for (const id of sel.services) {
    const s = bookable.get(id)
    if (s) {
      items.push({ kind: 'service', id, name: s.name, price: s.price, minutes: s.minutes })
      kept.services.push(id)
    } else {
      const name = data.services.find((x) => x.id === id)?.name
      if (name) dropped.push(name)
      else droppedUnnamed++
    }
  }
  const packageServices = new Set<string>()
  for (const id of sel.packages) {
    const p = data.packages.find((x) => x.id === id)
    const view = p && packageView(p, data.services, data.categories)
    if (p && view?.shown) {
      items.push({ kind: 'package', id, name: p.name, price: p.price, minutes: view.minutes })
      kept.packages.push(id)
      p.serviceIds.forEach((s) => packageServices.add(s))
    } else if (p?.name) dropped.push(p.name)
    else droppedUnnamed++
  }
  // A service already inside a picked package is never counted twice (C-034).
  for (let i = items.length - 1; i >= 0; i--)
    if (items[i].kind === 'service' && packageServices.has(items[i].id)) items.splice(i, 1)
  kept.services = kept.services.filter((s) => !packageServices.has(s))
  const price = items.reduce((sum, i) => sum + i.price, 0)
  const minutes = items.reduce((sum, i) => sum + i.minutes, 0)
  const label = items.length
    ? translate(lang, 'menu.totals', {
        price: formatter(lang).money(price),
        duration: formatMinutes(minutes, lang),
      })
    : translate(lang, 'menu.pickAtLeastOne')
  return { items, price, minutes, label, dropped, droppedUnnamed, kept }
}
