import { describe, expect, it } from 'vitest'
import { rebookSelection } from './rebook'
import { selectionTotals, type MenuData, type SelectedItem } from './selection'

// Today's menu: prices have changed since her visit; "Full arms" is hidden, "Old wax" deleted, "Bleach" is in a
// deleted category, the "Off" package is hidden.
const today: MenuData = {
  categories: [
    { id: 'face', name: 'Facial', order: 1 },
    { id: 'brow', name: 'Threading', order: 2 },
  ],
  services: [
    {
      id: 'facial',
      categoryId: 'face',
      name: 'Fruit facial',
      minutes: 60,
      price: 950,
      order: 1,
      visible: true,
    },
    { id: 'thread', categoryId: 'brow', name: 'Threading', minutes: 15, price: 70, order: 2, visible: true },
    { id: 'arms', categoryId: 'brow', name: 'Full arms', minutes: 30, price: 350, order: 3, visible: false },
    { id: 'old', categoryId: 'gone', name: 'Bleach', minutes: 20, price: 200, order: 1, visible: true },
  ],
  packages: [
    { id: 'p1', name: 'Glow', price: 990, serviceIds: ['facial', 'thread'], order: 1, visible: true },
    { id: 'p2', name: 'Off', price: 100, serviceIds: ['thread'], order: 2, visible: false },
  ],
}

const item = (kind: 'service' | 'package', id: string, name: string, price: number): SelectedItem => ({
  kind,
  id,
  name,
  price,
  minutes: 30,
})

describe('book again', () => {
  it("AC-1: the same visible services are kept, priced from today's menu", () => {
    const past = [item('service', 'facial', 'Fruit facial', 900), item('service', 'thread', 'Threading', 60)]
    const { selection, left } = rebookSelection(past, today)
    expect(selection).toEqual({ services: ['facial', 'thread'], packages: [] })
    expect(left).toEqual([])
    // Only ids are kept, so the price is today's (₹950 + ₹70), never the ₹960 she paid.
    expect(selectionTotals(selection, today).price).toBe(1020)
    expect(selectionTotals(selection, today).minutes).toBe(75)
    // Packages come back as packages.
    expect(rebookSelection([item('package', 'p1', 'Glow', 900)], today).selection).toEqual({
      services: [],
      packages: ['p1'],
    })
  })

  it('V-1: hidden or deleted services are left out and named', () => {
    const past = [
      item('service', 'facial', 'Fruit facial', 900),
      item('service', 'arms', 'Full arms', 300), // hidden now
      item('service', 'wax', 'Old wax', 250), // deleted
      item('service', 'old', 'Bleach', 200), // its category was deleted
      item('package', 'p2', 'Off', 100), // package hidden
    ]
    const { selection, left } = rebookSelection(past, today)
    expect(selection).toEqual({ services: ['facial'], packages: [] })
    // Named as she booked them, even when the service no longer exists.
    expect(left).toEqual(['Full arms', 'Old wax', 'Bleach', 'Off'])
    expect(rebookSelection([item('service', 'wax', 'Old wax', 250)], today)).toEqual({
      selection: { services: [], packages: [] },
      left: ['Old wax'],
    })
  })
})
