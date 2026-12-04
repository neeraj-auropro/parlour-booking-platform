import { useEffect } from 'react'
import { useLocation, useNavigate, useRouteError } from 'react-router'
import { ErrorPanel } from './ErrorPanel'
import { logError } from './log'

/** Route `errorElement`: logs the error once and offers Try again (re-runs the same route). */
export function ErrorScreen() {
  const error = useRouteError()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    logError(error, { where: 'route', path: location.pathname })
  }, [error, location.pathname])
  return (
    <main className="min-h-screen bg-bg p-4 text-ink">
      <ErrorPanel
        onRetry={() => {
          void navigate(location.pathname + location.search, { replace: true, state: { retry: Date.now() } })
        }}
      />
    </main>
  )
}
