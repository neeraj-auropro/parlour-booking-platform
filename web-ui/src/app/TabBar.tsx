import { NavLink } from 'react-router'

export interface Tab {
  to: string
  label: string
  end?: boolean
}

/**
 * Bottom tab bar (prototype `.tabbar`), inside the content column, clear of the iPhone home
 * indicator (safe-area padding). NavLink marks the current tab with aria-current="page".
 */
export function TabBar({ label, tabs }: { label: string; tabs: Tab[] }) {
  return (
    <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface">
      <div className="mx-auto flex max-w-content px-1 pt-1 pb-safe">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `min-h-tap flex flex-1 items-center justify-center text-small ${
                isActive ? 'font-semibold text-primary' : 'text-muted'
              }`
            }
          >
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
