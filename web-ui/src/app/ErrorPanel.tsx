import { Button } from '../ui'

/** What the person sees when something breaks: what happened, and a way to try again. */
export function ErrorPanel({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card bg-danger-soft p-4 text-danger">
      <h1 className="font-heading text-heading">Something went wrong</h1>
      <p>This part of the app hit a problem. Your bookings are safe. Please try again.</p>
      <div>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  )
}
