import { beforeEach, describe, expect, it } from 'vitest'
import { readSelection, selectionTotals, writeSelection, type MenuData } from './selection'

const data: MenuData = {
  categories: [
    { id: 'face', name: 'Facial', order: 1 },
    { id: 'brow', name: 'Threading', order: 2 },
  ],
  services: [
    { id: 'facial', categoryId: 'face', name: 'Facial', minutes: 60, price: 800, order: 1, visible: true },
    { id: 'thread', categoryId: 'brow', name: 'Threading', minutes: 15, price: 50, order: 2, visible: true },
    { id: 'lip', categoryId: 'brow', name: 'Upper lip', minutes: 15, price: 40, order: 3, visible: true },
    { id: 'hidden', categoryId: 'brow', name: 'Old wax', minutes: 30, price: 300, order: 4, visible: false },
  ],
  packages: [
    { id: 'p1', name: 'Glow', price: 820, serviceIds: ['facial', 'thread'], order: 1, visible: true },
    { id: 'p2', name: 'Off', price: 100, serviceIds: ['thread', 'lip'], order: 2, visible: false },
  ],
}

beforeEach(() => {
  sessionStorage.clear()
})

describe('selection', () => {
  it('AC-1: Facial ₹800 60 min + Threading ₹50 15 min → ₹850 and 1 hr 15 min, and either can be removed', () => {
    const both = selectionTotals({ services: ['facial', 'thread'], packages: [] }, data)
    expect(both.price).toBe(850)
    expect(both.minutes).toBe(75)
    expect(both.label).toBe('₹850 · 1 hr 15 min')
    expect(both.items.map((i) => i.name)).toEqual(['Facial', 'Threading'])
    const one = selectionTotals({ services: ['thread'], packages: [] }, data)
    expect(one.label).toBe('₹50 · 15 min')
    expect(selectionTotals({ services: [], packages: [] }, data).label).toBe('Pick at least one')
    // A package counts once, at its own price and its services' total time.
    expect(selectionTotals({ services: ['lip'], packages: ['p1'] }, data).label).toBe('₹860 · 1 hr 30 min')
    // A service inside a picked package is not counted twice.
    const overlap = selectionTotals({ services: ['facial', 'lip'], packages: ['p1'] }, data)
    expect(overlap.label).toBe('₹860 · 1 hr 30 min')
    expect(overlap.kept).toEqual({ services: ['lip'], packages: ['p1'] })
  })

  it('V-1: totals come from current service data, not values cached when the page loaded', () => {
    const later: MenuData = {
      ...data,
      services: data.services.map((s) => (s.id === 'facial' ? { ...s, price: 900, minutes: 75 } : s)),
    }
    expect(selectionTotals({ services: ['facial', 'thread'], packages: [] }, later).label).toBe(
      '₹950 · 1 hr 30 min',
    )
    // Hidden, removed and unknown items drop out, and are reported by name where known.
    const t = selectionTotals({ services: ['facial', 'hidden', 'gone'], packages: ['p2'] }, data)
    expect(t.kept).toEqual({ services: ['facial'], packages: [] })
    // an item gone from the menu entirely is counted, never named by a stand-in phrase (LNG-002 V-2)
    expect(t.dropped).toEqual(['Old wax', 'Off'])
    expect(t.droppedUnnamed).toBe(1)
    expect(t.label).toBe('₹800 · 1 hr')
  })

  it('the selection is kept for the next step, and a broken saved value is ignored', () => {
    expect(readSelection()).toEqual({ services: [], packages: [] })
    writeSelection({ services: ['facial'], packages: ['p1'] })
    expect(readSelection()).toEqual({ services: ['facial'], packages: ['p1'] })
    sessionStorage.setItem('parlour.selection', '{oops')
    expect(readSelection()).toEqual({ services: [], packages: [] })
    sessionStorage.setItem('parlour.selection', JSON.stringify({ services: [1, 'x'], packages: 'p1' }))
    expect(readSelection()).toEqual({ services: ['x'], packages: [] })
  })
})
