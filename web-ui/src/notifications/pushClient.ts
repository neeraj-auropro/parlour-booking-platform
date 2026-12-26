// NTF-004: after a change is saved, ask the Worker to push it to the person it concerns. Fire-and-forget: the change
// and its bell item are already saved, so a missing, slow or failing Worker never gets in her way (AC-2). Only when
// the Worker's address is configured (VITE_WORKER_URL; none yet, C-066). The Worker decides who and what (V-1).
import { getFirebase } from '../firebase'

export function requestPush(bookingId: string, kind: string): void {
  const base = (import.meta.env.VITE_WORKER_URL as string | undefined)?.replace(/\/$/, '')
  if (!base) return
  void (async () => {
    try {
      const token = await getFirebase().auth.currentUser?.getIdToken()
      if (!token) return
      await fetch(`${base}/api/push`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ bookingId, kind }),
        // Survives her closing the tab right after booking or cancelling.
        keepalive: true,
      })
    } catch {
      // The bell already has it; a push is an extra.
    }
  })()
}
