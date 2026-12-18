import { useContext, useEffect, useState } from 'react'
import { BellStoreContext, type BellData } from './bellStore'
import { firebaseBellStore } from './firebaseBellStore'

export type BellState =
  { status: 'loading' } | { status: 'ready'; data: BellData } | { status: 'error'; retry: () => void }

/** A bell, live (NTF-001 AC-1). The store comes from context (tests) or Firebase. */
export function useBell(bell: string): BellState {
  const injected = useContext(BellStoreContext)
  const [state, setState] = useState<BellState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const failed = () => {
      setState({
        status: 'error',
        retry: () => {
          setState({ status: 'loading' })
          setAttempt((n) => n + 1)
        },
      })
    }
    try {
      return (injected ?? firebaseBellStore()).watch(
        bell,
        (data) => {
          setState({ status: 'ready', data })
        },
        failed,
      )
    } catch {
      // Firebase could not start (no configuration): the bell stays, without a count; its page says why.
      failed()
      return undefined
    }
  }, [injected, bell, attempt])
  return state
}
