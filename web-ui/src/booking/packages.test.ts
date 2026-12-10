import { describe, expect, it } from 'vitest'
import type { Category } from '../owner/categories/categoryStore'
import type { Service } from '../owner/services/serviceStore'
import { formatMinutes, hiddenNote, packageView, type Package } from './packages'

const categories: Category[] = [
  { id: 'facial', name: 'Facial', order: 1 },
  { id: 'threading', name: 'Threading', order: 2 },
]
const svc = (id: string, name: string, minutes: number, price: number, extra: Partial<Service> = {}) =>
  ({ id, name, minutes, price, categoryId: 'facial', order: 1, visible: true, ...extra }) satisfies Service
const services = [
  svc('s1', 'Eyebrow threading', 15, 60, { categoryId: 'threading' }),
  svc('s5', 'Fruit facial', 60, 900),
  svc('s7', 'Hair spa', 60, 1200),
]
const festival: Package = {
  id: 'p2',
  name: 'Festival ready',
  price: 1900,
  serviceIds: ['s5', 's1', 's7'],
  order: 1,
  visible: true,
}

describe('package view', () => {
  it('AC-1: the owner creates a package from existing services with a package price → customers see what is included, the total duration and the saving', () => {
    const view = packageView(festival, services, categories)
    expect(view.items.map((i) => i.name)).toEqual(['Fruit facial', 'Eyebrow threading', 'Hair spa'])
    expect(view.minutes).toBe(135)
    expect(formatMinutes(view.minutes)).toBe('2 hr 15 min')
    expect(view.fullPrice).toBe(2160)
    expect(view.saving).toBe(260)
    expect(view.shown).toBe(true)
    expect(view.hiddenBecause).toEqual([])
  })

  it('AC-1: the saving follows the live service prices, never below zero', () => {
    const dearer = services.map((s) => (s.id === 's7' ? { ...s, price: 1500 } : s))
    expect(packageView(festival, dearer, categories).saving).toBe(560)
    const cheaper = services.map((s) => ({ ...s, price: 100 }))
    expect(packageView(festival, cheaper, categories).saving).toBe(0)
  })

  it('V-1: a package whose included service is hidden is hidden too, with a note shown to the owner', () => {
    const hidden = services.map((s) => (s.id === 's7' ? { ...s, visible: false } : s))
    const view = packageView(festival, hidden, categories)
    expect(view.shown).toBe(false)
    expect(view.hiddenBecause).toEqual(['Hair spa'])
    // Category gone or service deleted: also not bookable, so the package is hidden too.
    expect(packageView(festival, services, [categories[0]]).hiddenBecause).toEqual(['Eyebrow threading'])
    const removed = packageView(festival, services.slice(1), categories)
    expect(removed.shown).toBe(false)
    expect(removed.hiddenBecause).toEqual(['a removed service'])
    // A package the owner switched off is not shown either.
    expect(packageView({ ...festival, visible: false }, services, categories).shown).toBe(false)
  })

  it('V-1: a package that is no longer a valid bundle is hidden too, with a note for the owner', () => {
    // Malformed or old data (no usable service ids) never shows an empty package.
    const empty = packageView({ ...festival, serviceIds: [] }, services, categories)
    expect(empty.shown).toBe(false)
    expect(hiddenNote(empty)).toBe('Hidden from customers: a package needs at least 2 services.')
    // Service prices dropped so the package no longer saves anything (C-028).
    const cheaper = services.map((s) => ({ ...s, price: 100 }))
    const noSaving = packageView(festival, cheaper, categories)
    expect(noSaving.shown).toBe(false)
    expect(hiddenNote(noSaving)).toBe(
      "Hidden from customers: the price is no longer below the services' full price (₹300).",
    )
    const hidden = services.map((s) => (s.id === 's7' ? { ...s, visible: false } : s))
    expect(hiddenNote(packageView(festival, hidden, categories))).toBe(
      'Hidden from customers: includes Hair spa, which is not on the menu.',
    )
    expect(hiddenNote(packageView(festival, services, categories))).toBe('')
  })

  it('formats durations', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(60)).toBe('1 hr')
    expect(formatMinutes(150)).toBe('2 hr 30 min')
  })
})
