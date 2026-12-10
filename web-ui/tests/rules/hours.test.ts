// SET-006: the owner sets weekly hours on settings/parlour; they must be well-formed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const open = (o: string, c: string) => ({ open: o, close: c })
const week = {
  mon: open('10:00', '20:00'),
  tue: null,
  wed: open('10:00', '20:00'),
  thu: open('10:00', '20:00'),
  fri: open('10:00', '20:00'),
  sat: open('09:00', '21:00'),
  sun: open('09:00', '14:00'),
}

beforeAll(async () => {
  h = await rulesHarness('set006-hours')
  await h.seed((db) =>
    db.doc('settings/parlour').set({ name: 'Parlour', hours: week, rules: { slotStepMinutes: 15 } }),
  )
})

afterAll(async () => {
  await h.cleanup()
})

describe('weekly hours rules', () => {
  it('AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays', async () => {
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').update({ 'hours.mon': null, 'hours.tue': open('10:00', '20:00') }),
    )
    await h.allowed('signedOut', async (db) => {
      const hours = (await db.doc('settings/parlour').get()).get('hours') as typeof week
      expect(hours.mon).toBeNull()
      expect(hours.tue).toEqual(open('10:00', '20:00'))
    })
    await h.denied('customer', (db) => db.doc('settings/parlour').update({ 'hours.mon': null }))
  })

  it('hours must be seven days of null or { open, close } in HH:MM with opening before closing', async () => {
    const bad: Record<string, unknown>[] = [
      { 'hours.tue': open('20:00', '10:00') },
      { 'hours.tue': open('10:00', '10:00') },
      { 'hours.tue': open('9:00', '20:00') },
      { 'hours.tue': open('10:00', '24:30') },
      { 'hours.tue': { open: '10:00' } },
      { 'hours.tue': { open: '10:00', close: '20:00', note: 'x' } },
      { 'hours.tue': 'closed' },
      { 'hours.funday': null },
    ]
    for (const change of bad) {
      await h.denied('owner', (db) => db.doc('settings/parlour').update(change))
    }
    await h.denied('owner', (db) => db.doc('settings/parlour').update({ hours: { mon: null } }))
    // Changing other settings does not re-validate untouched hours.
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ name: 'Parlour 2' }))
  })

  it('AC-1: with no hours saved yet (fresh database), the owner can save a full week; a single day alone is refused', async () => {
    await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour' }))
    await h.denied('owner', (db) => db.doc('settings/parlour').update({ 'hours.mon': null }))
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').set({ hours: week }, { mergeFields: ['hours'] }),
    )
    await h.seed((db) => db.doc('settings/parlour').delete())
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').set({ hours: week }, { mergeFields: ['hours'] }),
    )
    await h.seed((db) =>
      db.doc('settings/parlour').set({ name: 'Parlour', hours: week, rules: { slotStepMinutes: 15 } }),
    )
  })
})
