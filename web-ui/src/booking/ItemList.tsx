import { formatMinutes } from './packages'
import { rupees, type SelectedItem } from './selection'

/** The services and packages of a booking, each with its time and price. */
export function ItemList({ items }: { items: SelectedItem[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((i) => (
        <li key={`${i.kind}-${i.id}`} className="flex justify-between gap-3">
          <span>{i.name}</span>
          <span className="text-muted">
            {formatMinutes(i.minutes)} · {rupees(i.price)}
          </span>
        </li>
      ))}
    </ul>
  )
}
