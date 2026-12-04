import { useEffect } from 'react'
import { useLocation, useNavigate, useRouteError } from 'react-router'
import { ErrorPanel } from './ErrorPanel'
import { logError } from './log'
import { isChunkLoadError, reloadPage } from './reload'

/**
 * Route `errorElement`: logs the error and offers Try again. A render error retries the same route;
 * a chunk that failed to load (e.g. after a new deploy) reloads the page instead, because retrying
 * the same missing file can never succeed.
 */
export function ErrorScreen() {
  const error = useRouteError()
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    logError(error, { where: 'route', path: location.pathname })
  }, [error, location.pathname])
  const owner = location.pathname.startsWith('/owner')
  return (
    <main className="min-h-screen bg-bg p-4 text-ink">
      <ErrorPanel
        homeHref={owner ? '/owner' : '/'}
        onRetry={() => {
          if (isChunkLoadError(error)) {
            reloadPage()
            return
          }
          void navigate(location.pathname + location.search, { replace: true, state: { retry: Date.now() } })
        }}
      />
    </main>
  )
}
