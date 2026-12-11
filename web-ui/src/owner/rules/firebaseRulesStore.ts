import { collection, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import type { Service } from '../services/serviceStore'
import { DEFAULT_RULES, SLOT_STEPS, type BookingRules, type RulesData, type RulesStore } from './rulesStore'

const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback

function readRules(raw: unknown): BookingRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const step = r.slotStepMinutes
  return {
    windowDays: whole(r.windowDays, 1, 365, DEFAULT_RULES.windowDays),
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
      let capacity = 1
      let services: Service[] | undefined
      const emit = () => {
        if (rules && services) cb({ rules, capacity, services } satisfies RulesData)
      }
      const stops = [
        onSnapshot(
          parlour,
          (snap) => {
            rules = readRules(snap.get('rules'))
            const c: unknown = snap.get('capacity')
            capacity = typeof c === 'number' && Number.isInteger(c) && c >= 1 && c <= 20 ? c : 1
            emit()
          },
          onError,
        ),
        onSnapshot(
          query(collection(db, 'services'), orderBy('order')),
          (snap) => {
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
    async save(rules) {
      // Only these five fields of `rules` are replaced; creates settings/parlour if missing.
      await setDoc(
        parlour,
        { rules },
        {
          mergeFields: [
            'rules.windowDays',
            'rules.minNoticeHours',
            'rules.slotStepMinutes',
            'rules.requestExpiryHours',
            'rules.cancelCutoffHours',
          ],
        },
      )
    },
  }
}
