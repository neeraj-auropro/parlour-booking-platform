import { Button } from '../ui'

/** What the person sees when something breaks: what happened, Try again, and a way home. */
export function ErrorPanel({ onRetry, homeHref = '/' }: { onRetry: () => void; homeHref?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card bg-danger-soft p-4 text-danger">
      <h1 className="font-heading text-heading">Something went wrong</h1>
      <p>This part of the app hit a problem. Your bookings are safe. Please try again.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
        <a
          href={homeHref}
          className="min-h-tap inline-flex items-center rounded-round px-5 font-semibold text-primary"
        >
          Go home
        </a>
      </div>
    </div>
  )
}
