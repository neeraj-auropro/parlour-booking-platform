import { collection, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore'
import { DEFAULT_CAPACITY } from '../../booking/defaults'
import { MAX_WINDOW_DAYS } from '../../booking/slots'
import { getFirebase } from '../../firebase'
import { cacheParts, WITH_METADATA } from '../../firebase/serverAnswer'
import type { Service } from '../services/serviceStore'
import { DEFAULT_RULES, SLOT_STEPS, type BookingRules, type RulesData, type RulesStore } from './rulesStore'

const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback

function readRules(raw: unknown): BookingRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const step = r.slotStepMinutes
  return {
    // A longer window saved before the 60-day limit reads as the limit, which is what customers are offered.
    windowDays: Math.min(whole(r.windowDays, 1, 365, DEFAULT_RULES.windowDays), MAX_WINDOW_DAYS),
    minNoticeHours: whole(r.minNoticeHours, 0, 72, DEFAULT_RULES.minNoticeHours),
    slotStepMinutes: SLOT_STEPS.some((s) => s === step) ? (step as number) : DEFAULT_RULES.slotStepMinutes,
    requestExpiryHours: whole(r.requestExpiryHours, 1, 72, DEFAULT_RULES.requestExpiryHours),
    cancelCutoffHours: whole(r.cancelCutoffHours, 0, 72, DEFAULT_RULES.cancelCutoffHours),
  }
}

export function firebaseRulesStore(): RulesStore {
  const { db } = getFirebase()
  const parlour = doc(db, 'settings', 'parlour')
  return {
    watch(cb, onError) {
      let rules: BookingRules | undefined
      let capacity = DEFAULT_CAPACITY
      let services: Service[] | undefined
      let saved = false
      const parts = cacheParts()
      const emit = () => {
        if (rules && services) cb({ rules, capacity, services, saved } satisfies RulesData, parts.meta())
      }
      const stops = [
        onSnapshot(
          parlour,
          WITH_METADATA,
          (snap) => {
            parts.note('parlour', snap.metadata.fromCache)
            // Rules, not just the document: offline it may exist only through another unsent change (hours).
            saved = snap.exists() && snap.get('rules') !== undefined
            rules = readRules(snap.get('rules'))
            const c: unknown = snap.get('capacity')
            capacity =
              typeof c === 'number' && Number.isInteger(c) && c >= 1 && c <= 20 ? c : DEFAULT_CAPACITY
            emit()
          },
          onError,
        ),
        onSnapshot(
          query(collection(db, 'services'), orderBy('order')),
          WITH_METADATA,
          (snap) => {
            parts.note('services', snap.metadata.fromCache)
            services = snap.docs.map((d) => ({
              id: d.id,
              categoryId: String(d.get('categoryId') ?? ''),
              name: String(d.get('name') ?? ''),
              minutes: Number(d.get('minutes') ?? 0),
              price: Number(d.get('price') ?? 0),
              order: Number(d.get('order') ?? 0),
              visible: d.get('visible') === true,
            }))
            emit()
          },
          onError,
        ),
      ]
      return () => {
        stops.forEach((stop) => {
          stop()
        })
      }
    },
    async saveCapacity(capacity) {
      await setDoc(parlour, { capacity }, { mergeFields: ['capacity'] })
    },
    async save(change) {
      // Only the rules given are replaced (every other field is untouched); creates settings/parlour if missing.
      await setDoc(parlour, { rules: change }, { mergeFields: Object.keys(change).map((k) => `rules.${k}`) })
    },
  }
}
