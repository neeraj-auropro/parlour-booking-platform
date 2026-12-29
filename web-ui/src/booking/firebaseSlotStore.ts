import { doc, onSnapshot } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { cacheParts, WITH_METADATA } from '../firebase/serverAnswer'
import type { ParlourSettings } from './availability'
import type { Block } from './blocks'
import { firebaseMenuStore } from './firebaseMenuStore'
import { readHolds } from './holds'
import { readSettings } from './readSettings'
import { parlourDate } from './slots'
import { upcomingBlocks } from './upcomingBlocks'
import type { MenuData } from './selection'
import type { SlotStore } from './slotStore'

const text = (v: unknown) => (typeof v === 'string' ? v : null)

export function firebaseSlotStore(): SlotStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(cb, onError) {
      let settings: ParlourSettings | undefined
      let blocks: Block[] | undefined
      let menu: MenuData | undefined
      const parts = cacheParts()
      const emit = () => {
        if (settings && blocks && menu) cb({ settings, blocks, menu }, parts.meta())
      }
      const stops = [
        onSnapshot(
          doc(db, 'settings', 'parlour'),
          WITH_METADATA,
          (snap) => {
            parts.note('settings', snap.metadata.fromCache)
            settings = readSettings((f) => snap.get(f) as unknown)
            emit()
          },
          onError,
        ),
        onSnapshot(
          // Blocks ending today or later: the times offered never reach back into the past.
          upcomingBlocks(db, parlourDate(new Date())),
          WITH_METADATA,
          (snap) => {
            parts.note('blocks', snap.metadata.fromCache)
            blocks = snap.docs.map((d) => ({
              id: d.id,
              from: text(d.get('from')) ?? '',
              to: text(d.get('to')) ?? '',
              start: text(d.get('start')),
              end: text(d.get('end')),
              reason: text(d.get('reason')) ?? '',
            }))
            emit()
          },
          onError,
        ),
        firebaseMenuStore().watch((m, meta) => {
          parts.note('menu', meta?.fromCache ?? false)
          menu = m
          emit()
        }, onError),
      ]
      return () => {
        stops.forEach((stop) => {
          stop()
        })
      }
    },
    watchHeld: (date, cb, onError) =>
      onSnapshot(
        doc(db, 'slots', date),
        WITH_METADATA,
        (snap) => {
          const held = readHolds(snap.get('holds'))
          cb(held, { fromCache: snap.metadata.fromCache })
        },
        onError,
      ),
  }
}
