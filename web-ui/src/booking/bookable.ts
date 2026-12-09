import type { Category } from '../owner/categories/categoryStore'
import type { Service } from '../owner/services/serviceStore'

/**
 * What customers may book (SET-004): shown services whose category still exists. The customer menu and
 * booking steps (BKG-001…003) must offer only these; BKG-003's rules must refuse the rest (C-023).
 */
export function bookableServices(services: Service[], categories: Category[]): Service[] {
  const live = new Set(categories.map((c) => c.id))
  return services.filter((s) => s.visible && live.has(s.categoryId))
}
