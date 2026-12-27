import { useContext, useEffect, useState } from 'react'
import { serverGate } from '../firebase/serverAnswer'
import { BellStoreContext, type BellData } from './bellStore'
import { firebaseBellStore } from './firebaseBellStore'

export type BellState =
  { status: 'loading' } | { status: 'ready'; data: BellData } | { status: 'error'; retry: () => void }

const LOADING: BellState = { status: 'loading' }

/** A bell, live (NTF-001 AC-1). The store comes from context (tests) or Firebase. */
export function useBell(bell: string): BellState {
  const injected = useContext(BellStoreContext)
  // Kept with the bell (and attempt) it belongs to, so switching to another person's bell never shows the previous
  // count, and Try again shows loading at once.
  const [shown, setShown] = useState<{ bell: string; attempt: number; state: BellState }>({
    bell,
    attempt: 0,
    state: LOADING,
  })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const put = (state: BellState) => {
      setShown({ bell, attempt, state })
    }
    const failed = () => {
      put({
        status: 'error',
        retry: () => {
          setAttempt((n) => n + 1)
        },
      })
    }
    // An empty bell from the phone's cache is not an answer: never "No notifications yet" before the server says so;
    // offline (or "online" with no internet, after a while) the error state instead (CX-013).
    const gate = serverGate(failed)
    try {
      const stop = (injected ?? firebaseBellStore()).watch(
        bell,
        (data, meta) => {
          if (gate.shows(data.items.length === 0, meta)) put({ status: 'ready', data })
        },
        failed,
      )
      return () => {
        gate.stop()
        stop()
      }
    } catch {
      // Firebase could not start (no configuration): the bell stays, without a count; its page says why.
      failed()
      return undefined
    }
  }, [injected, bell, attempt])
  return shown.bell === bell && shown.attempt === attempt ? shown.state : LOADING
}
