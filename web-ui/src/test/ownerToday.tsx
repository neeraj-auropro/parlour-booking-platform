import type { ReactNode } from 'react'
import { RequestStoreContext, type RequestStore } from '../owner/requests/requestStore'
import { TodayStoreContext, type TodayStore } from '../owner/today/todayStore'

const never = () => Promise.reject(new Error('not used in this test'))

/**
 * ADM-001: `/owner` (Today) reads requests and today's bookings. Tests that only pass through it (sign-in, sign-out,
 * the shell) get stores with an empty day and no requests, instead of the real Firebase.
 */
export function QuietOwnerToday({ children }: { children: ReactNode }) {
  const today: TodayStore = {
    now: () => new Date(),
    watch: (_date, cb) => {
      cb([])
      return () => undefined
    },
  }
  const requests: RequestStore = {
    now: () => new Date(),
    watch: (cb) => {
      cb({ requests: [], menu: { categories: [], services: [], packages: [] } })
      return () => undefined
    },
    confirm: never,
    decline: never,
    approveReschedule: never,
    declineReschedule: never,
    suggestTimes: never,
    suggest: never,
  }
  return (
    <RequestStoreContext.Provider value={requests}>
      <TodayStoreContext.Provider value={today}>{children}</TodayStoreContext.Provider>
    </RequestStoreContext.Provider>
  )
}
