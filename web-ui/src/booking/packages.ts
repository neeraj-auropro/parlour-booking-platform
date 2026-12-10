import type { Category } from '../owner/categories/categoryStore'
import type { Service } from '../owner/services/serviceStore'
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
  /** Whether customers may see it: switched on and every included service bookable (V-1). */
  shown: boolean
  /** Included services that are hidden, in a deleted category, or removed — why it is not shown. */
  hiddenBecause: string[]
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
  return {
    items,
    minutes,
    fullPrice,
    saving: Math.max(0, fullPrice - pkg.price),
    shown: pkg.visible && hiddenBecause.length === 0,
    hiddenBecause,
  }
}

/** "45 min", "1 hr", "2 hr 15 min". */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${String(m)} min`
  return m ? `${String(h)} hr ${String(m)} min` : `${String(h)} hr`
}
