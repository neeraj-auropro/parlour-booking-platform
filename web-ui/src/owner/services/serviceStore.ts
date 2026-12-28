import type { AnswerMeta } from '../../firebase/serverAnswer'
import { createContext } from 'react'
import type { Category } from '../categories/categoryStore'

export interface Service {
  id: string
  categoryId: string
  name: string
  minutes: number
  price: number
  order: number
  visible: boolean
  /** CX-002 (C-079): optional short text on the menu, at most 120 characters; absent when there is none. */
  description?: string
}

export type NewService = Omit<Service, 'id'>

/** What the Services screen shows: categories in menu order, their services, and the slot step. */
export interface Menu {
  categories: Category[]
  services: Service[]
  /** settings/parlour.rules.slotStepMinutes — durations must be a multiple of it (SET-002 V-1). */
  slotStep: number
}

/** The owner's services (SET-002). Firebase implements it; tests use an in-memory store. */
export interface ServiceStore {
  /** Live menu; calls onError if it cannot be read. Returns an unsubscribe. */
  /** `fromCache`: (part of) the answer came from the phone's cache (an empty one is not an answer yet: CX-013). */
  watch: (cb: (menu: Menu, meta?: AnswerMeta) => void, onError: () => void) => () => void
  add: (service: NewService) => Promise<void>
  /** SET-003: replace a service's details (writes only services/{id}; bookings keep their own price). */
  update: (id: string, changes: Partial<NewService>) => Promise<void>
  /** SET-004: show or hide a service on the customer menu. */
  setVisible: (id: string, visible: boolean) => Promise<void>
}

export const ServiceStoreContext = createContext<ServiceStore | null>(null)
