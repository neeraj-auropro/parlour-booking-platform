// LNG-001 AC-4: when her record is made (or her details saved), the language she chose on this phone goes with it,
// so a choice made before she had a record still follows her to another phone. Firestore mocked.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const writes: { path: string; data: Record<string, unknown>; options: unknown }[] = []

vi.mock('../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  serverTimestamp: () => 'SERVER_TIME',
  setDoc: (ref: { path: string }, data: Record<string, unknown>, options: unknown) => {
    writes.push({ path: ref.path, data, options })
    return Promise.resolve()
  },
  getDoc: () => Promise.resolve({ exists: () => false }),
}))

const { firebaseCustomerStore } = await import('./firebaseCustomerStore')
const details = { name: 'Asha', phone: '9876543210', guest: false }

beforeEach(() => {
  writes.length = 0
  localStorage.clear()
})

describe('firebaseCustomerStore.saveDetails (LNG-001 AC-4)', () => {
  it('AC-4: the language chosen on this phone is saved with her details', async () => {
    localStorage.setItem('parlour-lang', 'te')
    await firebaseCustomerStore().saveDetails('asha', details)
    expect(writes).toEqual([
      {
        path: 'customers/asha',
        data: { ...details, language: 'te', updatedAt: 'SERVER_TIME' },
        options: { merge: true },
      },
    ])
  })

  it('AC-4: with no choice on this phone (or a bad one) no language is written', async () => {
    await firebaseCustomerStore().saveDetails('asha', details)
    localStorage.setItem('parlour-lang', 'hi')
    await firebaseCustomerStore().saveDetails('asha', details)
    for (const w of writes) expect(w.data).not.toHaveProperty('language')
  })
})
