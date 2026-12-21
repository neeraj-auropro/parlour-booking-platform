import { createContext } from 'react'
import type { Break, WeekHours } from '../booking/slots'

/** What the home page shows from settings/parlour (CX-001). Placeholders until the owner's details arrive (C-008). */
export interface ParlourHome {
  name: string
  tagline: string
  area: string
  /** settings/parlour.whatsapp — the parlour's public number for calls and WhatsApp; '' if not set. */
  phone: string
  hours: WeekHours
  breaks: Break[]
}

/** Reads the parlour's public details once. Tests use an in-memory store. */
export interface HomeStore {
  /** The details, or null when the parlour has not been set up yet; rejects when they cannot be read. */
  load: () => Promise<ParlourHome | null>
}

export const HomeStoreContext = createContext<HomeStore | null>(null)
