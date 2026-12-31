import { NavLink } from 'react-router'

/** The side navigation's classes (wide screens only; every one starts with `wide:`). */
const SIDE = {
  nav: ' wide:sticky wide:top-0 wide:bottom-auto wide:col-start-1 wide:row-span-2 wide:row-start-1 wide:h-dvh wide:w-nav wide:border-t-0 wide:border-r',
  row: ' wide:mx-0 wide:max-w-none wide:flex-col wide:gap-1 wide:p-3',
  link: ' wide:flex-none wide:justify-start wide:rounded-control wide:px-4 wide:text-body',
  current: ' wide:bg-primary-soft',
}

export interface Tab {
  to: string
  label: string
  end?: boolean
}

/**
 * Bottom tab bar (prototype `.tabbar`), inside the content column, clear of the iPhone home
 * indicator (safe-area padding). NavLink marks the current tab with aria-current="page".
 *
 * `side` (ADM-006, owner only): from 768 px the same element becomes a sticky side navigation on the left, with
 * the links stacked. Customers never pass it, so their tab bar is exactly as before.
 */
export function TabBar({ label, tabs, side = false }: { label: string; tabs: Tab[]; side?: boolean }) {
  const wide = side ? SIDE : { nav: '', row: '', link: '', current: '' }
  return (
    <nav
      aria-label={label}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface${wide.nav}`}
    >
      <div className={`mx-auto flex max-w-content px-1 pt-1 pb-safe${wide.row}`}>
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `min-h-tap flex flex-1 items-center justify-center text-small ${
                isActive ? 'font-semibold text-primary' : 'text-muted'
              }${wide.link}${isActive ? wide.current : ''}`
            }
          >
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
