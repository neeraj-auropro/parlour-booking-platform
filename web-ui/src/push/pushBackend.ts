import { createContext } from 'react'

/**
 * Whether this phone/browser can show notifications: `ios-browser` is iPhone/iPad Safari not opened from the home
 * screen (Apple allows web notifications only for apps added to the home screen).
 */
export type PushSupport = 'supported' | 'ios-browser' | 'unsupported'

/** NTF-003: what the app needs from the browser. The browser implements it; tests use a fake. */
export interface PushBackend {
  support: () => PushSupport
  permission: () => NotificationPermission
  /** Shows the browser's own question; resolves with its answer ('denied' if the browser fails). */
  request: () => Promise<NotificationPermission>
}

export const PushBackendContext = createContext<PushBackend | null>(null)

interface Env {
  userAgent: string
  maxTouchPoints: number
  standalone: boolean
  hasNotification: boolean
}

/** Pure, so each platform combination is testable. */
export function supportFor(env: Env): PushSupport {
  // iPadOS reports itself as a Mac; a touch screen tells them apart.
  const apple =
    /iPhone|iPad|iPod/.test(env.userAgent) || (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1)
  if (apple && !env.standalone) return 'ios-browser'
  return env.hasNotification ? 'supported' : 'unsupported'
}

export function browserPushBackend(): PushBackend {
  const hasNotification = typeof window !== 'undefined' && 'Notification' in window
  return {
    support: () =>
      supportFor({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        standalone:
          (navigator as Navigator & { standalone?: boolean }).standalone === true ||
          // Older browsers (and test environments) have no matchMedia: treat as not installed.
          (typeof window.matchMedia === 'function' &&
            window.matchMedia('(display-mode: standalone)').matches),
        hasNotification,
      }),
    permission: () => (hasNotification ? Notification.permission : 'denied'),
    request: async () => {
      if (!hasNotification) return 'denied'
      try {
        return await Notification.requestPermission()
      } catch {
        return 'denied'
      }
    },
  }
}
