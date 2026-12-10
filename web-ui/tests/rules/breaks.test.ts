// SET-007: the owner sets daily breaks on settings/parlour.breaks; they must be well-formed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const brk = (start: string, end: string) => ({ start, end })
const week = {
  mon: { open: '10:00', close: '20:00' },
  tue: { open: '10:00', close: '20:00' },
  wed: { open: '10:00', close: '20:00' },
  thu: { open: '10:00', close: '20:00' },
  fri: { open: '10:00', close: '20:00' },
  sat: { open: '09:00', close: '21:00' },
  sun: null,
}

beforeAll(async () => {
  h = await rulesHarness('set007-breaks')
  await h.seed((db) =>
    db
      .doc('settings/parlour')
      .set({ name: 'Parlour', hours: week, breaks: [], rules: { slotStepMinutes: 15 } }),
  )
})

afterAll(async () => {
  await h.cleanup()
})

describe('daily breaks rules', () => {
  it('AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour', async () => {
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ breaks: [brk('14:00', '15:00')] }))
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('settings/parlour').get()).get('breaks')).toEqual([brk('14:00', '15:00')])
    })
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.doc('settings/parlour').update({ breaks: [] }))
    }
  })

  it('V-1: a break that would let a 13:30 hour-long booking through cannot be saved malformed', async () => {
    const bad: unknown[] = [
      [brk('15:00', '14:00')],
      [brk('14:00', '14:00')],
      [brk('2pm', '15:00')],
      [brk('14:00', '24:30')],
      [{ start: '14:00' }],
      [{ start: '14:00', end: '15:00', note: 'x' }],
      ['14:00-15:00'],
      { start: '14:00', end: '15:00' },
      [brk('09:00', '09:30'), brk('11:00', '11:15'), brk('14:00', '15:00'), brk('17:00', '17:15')],
      [brk('14:00', '15:00'), brk('15:00', '14:00')],
      [brk('11:00', '11:15'), brk('14:00', '15:00'), 'x'],
    ]
    for (const breaks of bad) {
      await h.denied('owner', (db) => db.doc('settings/parlour').update({ breaks }))
    }
    await h.allowed('owner', (db) =>
      db
        .doc('settings/parlour')
        .update({ breaks: [brk('11:00', '11:15'), brk('14:00', '15:00'), brk('17:00', '17:15')] }),
    )
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ breaks: [] }))
    // A fresh database: setting breaks alone creates the document.
    await h.seed((db) => db.doc('settings/parlour').delete())
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').set({ breaks: [brk('14:00', '15:00')] }, { mergeFields: ['breaks'] }),
    )
  })
})
