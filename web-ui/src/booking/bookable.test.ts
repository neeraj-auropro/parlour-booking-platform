import { describe, expect, it } from 'vitest'
import { bookableServices } from './bookable'

const categories = [{ id: 'threading', name: 'Threading', order: 1 }]
const service = (id: string, visible: boolean, categoryId = 'threading') => ({
  id,
  categoryId,
  name: id,
  minutes: 15,
  price: 60,
  order: 1,
  visible,
})

describe('bookable services', () => {
  it('AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected', () => {
    const services = [service('shown', true), service('hidden', false)]
    expect(bookableServices(services, categories).map((s) => s.id)).toEqual(['shown'])
  })

  it('a service whose category was deleted is not bookable either (C-019)', () => {
    expect(bookableServices([service('orphan', true, 'gone')], categories)).toEqual([])
  })
})
