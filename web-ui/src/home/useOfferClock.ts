import { useEffect, useState } from 'react'
import type { Offer } from './offers'

/**
 * CX-004: the current instant for drawing offer countdowns (C-075). Re-read every 30 seconds, when she comes back
 * to the app (background tabs and a resumed home-screen app throttle timers), and at the exact moment the next
 * offer ends, so an ended offer leaves the screen on its own.
 */
export function useOfferClock(now: () => Date, offers: readonly Pick<Offer, 'endsAt'>[] | null): Date {
  const [at, setAt] = useState(now)
  useEffect(() => {
    const tick = () => {
      setAt(now())
    }
    tick()
    const every = setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(every)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [now, offers])

  // The next end still to come, by the instant last read; a timer fires just as it passes.
  const nextEnd = (offers ?? [])
    .map((o) => o.endsAt.getTime())
    .filter((t) => t > at.getTime())
    .reduce((min, t) => Math.min(min, t), Infinity)
  useEffect(() => {
    if (nextEnd === Infinity) return
    // setTimeout holds at most ~24.8 days; a later end is picked up by the 30-second re-read first.
    const wait = Math.min(nextEnd - at.getTime(), 2 ** 31 - 1)
    const id = setTimeout(() => {
      setAt(now())
    }, wait)
    return () => {
      clearTimeout(id)
    }
  }, [nextEnd, at, now])
  return at
}
