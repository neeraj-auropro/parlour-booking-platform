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

type NotificationApi = Pick<typeof Notification, 'requestPermission'>

/**
 * The browser's question. Older Safari answers through a callback instead of a promise, so both are listened to and
 * the first answer wins; anything else (missing API, an error, no answer) counts as 'denied' — never a crash.
 */
export function requestPermission(api: NotificationApi | null): Promise<NotificationPermission> {
  if (!api) return Promise.resolve('denied')
  return new Promise((resolve) => {
    const answer = (p: unknown) => {
      resolve(p === 'granted' || p === 'denied' || p === 'default' ? p : 'denied')
    }
    try {
      const r: unknown = api.requestPermission(answer)
      if (r && typeof (r as Promise<unknown>).then === 'function')
        (r as Promise<unknown>).then(answer, () => {
          answer('denied')
        })
    } catch {
      answer('denied')
    }
  })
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
    request: () => requestPermission(hasNotification ? Notification : null),
  }
}
