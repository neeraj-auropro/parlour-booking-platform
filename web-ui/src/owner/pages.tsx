import { Placeholder } from '../app/Placeholder'
import { OwnerAccount } from './OwnerAccount'

// data-area marks owner-only code so the FND-005 V-1 build test can find it in every owner chunk.
export const OwnerToday = () => (
  <div data-area="owner-area">
    <Placeholder title="Today" story="ADM-001" />
  </div>
)
export const OwnerRequests = () => (
  <div data-area="owner-area">
    <Placeholder title="Requests" story="BKG-006" />
  </div>
)
export const OwnerCalendar = () => (
  <div data-area="owner-area">
    <Placeholder title="Calendar" story="ADM-002" />
  </div>
)
export const OwnerSettings = () => (
  <div data-area="owner-area" className="flex flex-col gap-4">
    <Placeholder title="Settings" story="SET-001" />
    <OwnerAccount />
  </div>
)
