import { Link } from 'react-router'
import { Placeholder } from '../app/Placeholder'
import { OwnerAccount } from './OwnerAccount'

// data-area marks owner-only code so the FND-005 V-1 build test can find it in every owner chunk.
export const OwnerCalendar = () => (
  <div data-area="owner-area">
    <Placeholder title="Calendar" story="ADM-002" />
  </div>
)
export { OwnerToday } from './today/OwnerToday'
export { OwnerRequests } from './requests/OwnerRequests'
export { OwnerNotifications } from './OwnerNotifications'
export { OwnerBooking } from './booking/OwnerBooking'
export { OwnerCategories } from './categories/OwnerCategories'
export { OwnerServices } from './services/OwnerServices'
export { OwnerHours } from './hours/OwnerHours'
export { OwnerBlocks } from './blocks/OwnerBlocks'
export { OwnerPackages } from './packages/OwnerPackages'
export { OwnerOffers } from './offers/OwnerOffers'
export { OwnerRules } from './rules/OwnerRules'
export { OwnerCustomers } from './customers/OwnerCustomers'
export { OwnerCustomer } from './customers/OwnerCustomer'
export { OwnerReviews } from './reviews/OwnerReviews'
export { OwnerEarnings } from './earnings/OwnerEarnings'

/** Settings hub: one row per area (SET stories add theirs), then the account (ACC-002). */
export const OwnerSettings = () => (
  <div data-area="owner-area" className="flex flex-col gap-4">
    <h1 className="font-heading text-display">Settings</h1>
    <nav aria-label="Settings" className="flex flex-col gap-3">
      <Link
        to="/owner/settings/categories"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Categories</span>
          <span className="block text-small text-muted">Groups and their order on the menu</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link
        to="/owner/settings/services"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Services</span>
          <span className="block text-small text-muted">Names, prices and how long each takes</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link
        to="/owner/settings/packages"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Packages</span>
          <span className="block text-small text-muted">Bundles of services at one price</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link
        to="/owner/settings/offers"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Offers</span>
          <span className="block text-small text-muted">Deals on the home page, with a countdown</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link
        to="/owner/settings/hours"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Hours &amp; days off</span>
          <span className="block text-small text-muted">When the parlour is open each day</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link
        to="/owner/settings/rules"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Booking rules</span>
          <span className="block text-small text-muted">How far ahead and how soon customers can book</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      {/* CX-007: until Today (ADM-001) has its Reviews link (C-070). */}
      <Link
        to="/owner/reviews"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Reviews</span>
          <span className="block text-small text-muted">Choose which reviews customers see</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      {/* ADM-005: Earnings lives here until ADM-001's Today screen links it (C-077). */}
      <Link
        to="/owner/earnings"
        className="flex min-h-tap items-center justify-between rounded-card border border-line bg-surface px-4 py-3"
      >
        <span>
          <span className="block font-semibold">Earnings</span>
          <span className="block text-small text-muted">Money from completed visits</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </nav>
    <OwnerAccount />
  </div>
)
