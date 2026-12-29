import { createContext } from 'react'
import type { Block } from '../booking/blocks'
import type { Break, WeekHours } from '../booking/slots'
import type { Offer } from './offers'
import type { HomeReview } from './reviews'

/** What the home page shows from settings/parlour (CX-001). Placeholders until the owner's details arrive (C-008). */
export interface ParlourHome {
  name: string
  tagline: string
  area: string
  /** settings/parlour.whatsapp — the parlour's public number for calls and WhatsApp; '' if not set. */
  phone: string
  hours: WeekHours
  breaks: Break[]
  /**
   * blocks/* ending today or later — whole days or times the parlour is closed (SET-008), for the open-now badge
   * (CX-003); null when they could not be read (the badge is then hidden rather than guessed).
   */
  blocks: Block[] | null
  /**
   * offers/* still to come when read (CX-004), soonest first; the home page drops each as it ends. Null when they
   * could not be read (the offers are then just not shown).
   */
  offers: Offer[] | null
  /** Approved reviews (CX-008), newest first; null when they could not be read (then just not shown). */
  reviews: HomeReview[] | null
}

/** Reads the parlour's public details once. Tests use an in-memory store. */
export interface HomeStore {
  /** The details, or null when the parlour has not been set up yet; rejects when they cannot be read. */
  load: () => Promise<ParlourHome | null>
  /** The current instant (tests set it); the phone's clock otherwise — display only (C-064). */
  now?: () => Date
}

export const HomeStoreContext = createContext<HomeStore | null>(null)
