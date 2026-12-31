import { useI18n } from '../i18n/useI18n'
import { formatMinutes } from './packages'
import type { SelectedItem } from './selection'

/** The services and packages of a booking, each with its time and price. */
export function ItemList({ items }: { items: SelectedItem[] }) {
  const { fmt, lang } = useI18n()
  return (
    <ul className="flex flex-col gap-2">
      {items.map((i) => (
        <li key={`${i.kind}-${i.id}`} className="flex justify-between gap-3">
          <span>{i.name}</span>
          <span className="text-muted">
            {formatMinutes(i.minutes, lang)} · {fmt.money(i.price)}
          </span>
        </li>
      ))}
    </ul>
  )
}
