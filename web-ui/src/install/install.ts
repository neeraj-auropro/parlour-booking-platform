// CX-013: add the app to the home screen. Chrome (Android) offers installation with a `beforeinstallprompt` event,
// which the app keeps and replays when she taps Install. iPhone Safari has no such event: Install there shows the
// Share → Add to Home Screen steps instead. Captured at startup (main.tsx), so an early offer is never missed.
import { useSyncExternalStore } from 'react'
import { supportFor } from '../push/pushBackend'

/** Chrome's install offer (not in TypeScript's DOM types). */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** localStorage: when she last tapped "Not now" (ms since 1970). */
export const DISMISS_KEY = 'parlour:install-dismissed'
/** "Not now" is remembered on this phone this long (C-069). */
const QUIET_MS = 14 * 86_400_000

interface State {
  offer: InstallPromptEvent | null
  installed: boolean
  dismissed: boolean
}

let state: State = { offer: null, installed: false, dismissed: false }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => {
    l()
  })
}

function readDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    return at > 0 && now - at < QUIET_MS
  } catch {
    return false // storage blocked: offer again next time rather than never
  }
}

/** Fresh state (tests, and the first read at startup). */
export function resetInstallState(): void {
  state = { offer: null, installed: false, dismissed: readDismissed() }
  listeners.forEach((l) => {
    l()
  })
}

/** Keeps Chrome's install offer for our own button, and forgets it once the app is installed. */
export function captureInstallPrompt(win: Window): void {
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // our banner replaces Chrome's own mini install bar
    set({ offer: e as InstallPromptEvent })
  })
  win.addEventListener('appinstalled', () => {
    set({ offer: null, installed: true })
  })
}

/** Running from the home screen already (Android standalone, or iPhone's home-screen app). */
function standalone(): boolean {
  const media =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
  return media || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export type InstallOffer = 'prompt' | 'ios-help' | null

/** What the banner can do: replay Chrome's offer, show the iPhone steps, or nothing (then there is no banner). */
export function installOffer(s: State = state): InstallOffer {
  if (s.installed || s.dismissed || standalone()) return null
  if (s.offer) return 'prompt'
  const ios =
    supportFor({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: false,
      hasNotification: true,
    }) === 'ios-browser'
  return ios ? 'ios-help' : null
}

export function useInstallOffer(): InstallOffer {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
  return installOffer(s)
}

/** Shows Chrome's own install dialog; the offer can be used once. */
export async function promptInstall(): Promise<void> {
  const offer = state.offer
  if (!offer) return
  set({ offer: null })
  try {
    await offer.prompt()
    const { outcome } = await offer.userChoice
    if (outcome === 'accepted') set({ installed: true })
  } catch {
    // Chrome refused to show its dialog (rare): the offer is used up; the banner goes until Chrome offers again.
  }
}

/** "Not now": hide the banner on this phone for 14 days. */
export function dismissInstall(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
  } catch {
    // storage blocked: hidden for this visit only
  }
  set({ dismissed: true })
}

resetInstallState()
