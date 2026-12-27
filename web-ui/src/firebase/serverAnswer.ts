// CX-013 (PR 134), shared by every live screen: offline, Firestore answers from the phone's cache, and an EMPTY answer
// from the cache only means nothing was kept on this phone — not that there are no bookings, notifications or services.
// No Firebase import here, so screens can use it without loading the SDK.

/** What a store says with each answer: whether (any part of) it came from the phone's cache, not the server. */
export interface AnswerMeta {
  fromCache: boolean
}

/** Listen options for stores: with metadata changes, the server confirming the same (empty) answer still arrives. */
export const WITH_METADATA = { includeMetadataChanges: true } as const

// Also compiled for Node (rules tests import the stores' types), where there is no DOM `navigator`.
const isOnline = () => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine !== false

/** How long an "online" phone waits for the server before the screen says it couldn't load. */
export const SERVER_WAIT_MS = 10_000

/**
 * For a screen: `shows(empty, meta)` says whether to show an answer. An empty answer from the cache is held back:
 * offline, `onUnreachable` is called at once; "online" with no internet (data pack over, a Wi-Fi sign-in page), after
 * SERVER_WAIT_MS. Any answer it shows cancels the wait, so a later server answer replaces the error by itself. Once the
 * server has answered, every answer shows: going offline re-sends the same data marked fromCache, and a list the server
 * said is empty stays a real empty list. `stop` cancels the wait when the screen stops listening.
 */
export function serverGate(onUnreachable: () => void, waitMs = SERVER_WAIT_MS) {
  let wait: ReturnType<typeof setTimeout> | undefined
  let answered = false
  const cancel = () => {
    clearTimeout(wait)
    wait = undefined
  }
  return {
    shows(empty: boolean, meta?: AnswerMeta): boolean {
      if (!meta?.fromCache) answered = true
      if (empty && meta?.fromCache && !answered) {
        if (!isOnline()) {
          cancel()
          onUnreachable()
        } else
          wait ??= setTimeout(() => {
            wait = undefined
            onUnreachable()
          }, waitMs)
        return false
      }
      cancel()
      return true
    },
    stop: cancel,
  }
}

/** For a store built from several listeners: the answer is from the cache while any part's last snapshot was. */
export function cacheParts() {
  const cached = new Set<string>()
  return {
    note(part: string, fromCache: boolean) {
      if (fromCache) cached.add(part)
      else cached.delete(part)
    },
    /** A part that is no longer listened to (a customer who left the list). */
    forget(part: string) {
      cached.delete(part)
    },
    meta: (): AnswerMeta => ({ fromCache: cached.size > 0 }),
  }
}
