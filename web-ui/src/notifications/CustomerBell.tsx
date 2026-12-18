import { Bell } from './Bell'
import { useSessionUid } from './useSessionUid'

/**
 * NTF-001: the customer's bell — once she has a session on this phone (a guest booking or Google), on her own uid.
 * Its own lazy chunk (CustomerLayout), so the customer screens never wait for Firebase to paint.
 */
export default function CustomerBell() {
  const uid = useSessionUid()
  return uid ? <Bell bell={uid} to="/notifications" /> : null
}
