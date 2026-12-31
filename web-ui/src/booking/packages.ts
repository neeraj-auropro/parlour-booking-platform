import type { Category } from '../owner/categories/categoryStore'
import type { Service } from '../owner/services/serviceStore'
import { translate } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'
import { bookableServices } from './bookable'

/** A bundle of services at one price (SET-005): `packages/{id}`. */
export interface Package {
  id: string
  name: string
  price: number
  serviceIds: string[]
  order: number
  visible: boolean
}

export interface PackageView {
  /** Included services in the owner's order; a deleted one is named "a removed service". */
  items: { id: string; name: string }[]
  /** Total time of the included services. */
  minutes: number
  /** What the included services cost one by one, at today's prices. */
  fullPrice: number
  /** fullPrice − package price, never below 0. */
  saving: number
  /**
   * Whether customers may see it: switched on, every included service bookable (V-1), at least 2 services and
   * still cheaper than its services one by one (C-028).
   */
  shown: boolean
  /** Included services that are hidden, in a deleted category, or removed — why it is not shown. */
  hiddenBecause: string[]
  /** A package that is no longer a valid bundle: fewer than 2 services, or no saving at today's prices. */
  problem: 'too-few' | 'no-saving' | null
}

export const REMOVED = 'a removed service'

/**
 * What customers see of a package (SET-005 AC-1) and whether they see it at all (V-1). The customer menu
 * (BKG-001) must show packages only through this (C-027), always with live service prices.
 */
export function packageView(pkg: Package, services: Service[], categories: Category[]): PackageView {
  const byId = new Map(services.map((s) => [s.id, s]))
  const bookable = new Set(bookableServices(services, categories).map((s) => s.id))
  const included = pkg.serviceIds.map((id) => byId.get(id))
  const items = pkg.serviceIds.map((id, i) => ({ id, name: included[i]?.name ?? REMOVED }))
  const minutes = included.reduce((sum, s) => sum + (s?.minutes ?? 0), 0)
  const fullPrice = included.reduce((sum, s) => sum + (s?.price ?? 0), 0)
  const hiddenBecause = items.filter((item) => !bookable.has(item.id)).map((item) => item.name)
  const saving = Math.max(0, fullPrice - pkg.price)
  const problem = items.length < 2 ? 'too-few' : saving === 0 ? 'no-saving' : null
  return {
    items,
    minutes,
    fullPrice,
    saving,
    shown: pkg.visible && hiddenBecause.length === 0 && problem === null,
    hiddenBecause,
    problem,
  }
}

/** The note on the owner's card saying why customers don't see a package; empty when they do (or she hid it). */
export function hiddenNote(view: PackageView): string {
  if (view.hiddenBecause.length)
    return `Hidden from customers: includes ${view.hiddenBecause.join(', ')}, which ${
      view.hiddenBecause.length > 1 ? 'are' : 'is'
    } not on the menu.`
  if (view.problem === 'too-few') return 'Hidden from customers: a package needs at least 2 services.'
  if (view.problem === 'no-saving')
    return `Hidden from customers: the price is no longer below the services' full price (₹${view.fullPrice.toLocaleString('en-IN')}).`
  return ''
}

/** "45 min", "1 hr", "2 hr 15 min" in English; owner screens keep the English default (LNG-003). */
export function formatMinutes(total: number, lang: Language = 'en'): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  const minutes = translate(lang, 'common.duration.minutes', { count: m })
  if (!h) return minutes
  const hours = translate(lang, 'common.duration.hours', { count: h })
  return m ? translate(lang, 'common.duration.hoursMinutes', { hours, minutes }) : hours
}
