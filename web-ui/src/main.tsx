import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppErrorBoundary } from './app/AppErrorBoundary'
import { routes } from './app/routes'
import { I18nProvider } from './i18n/I18nProvider'
import { captureInstallPrompt } from './install/install'
import './styles/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

// A new deploy renames lazy chunks; if an old one is missing, reload once to get the new version.
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem('reloaded-after-deploy')) return
  sessionStorage.setItem('reloaded-after-deploy', '1')
  event.preventDefault()
  window.location.reload()
})

// CX-013: keep Chrome's install offer for the home page's Install button (it can fire before React renders).
captureInstallPrompt(window)

// CX-013: the service worker keeps the app shell for offline use. Production only: the dev server stays uncached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}

const router = createBrowserRouter(routes)

createRoot(root).render(
  <StrictMode>
    {/* LNG-001: above the error boundary and the router, so every screen switches language in place */}
    <I18nProvider>
      <AppErrorBoundary>
        <RouterProvider router={router} />
      </AppErrorBoundary>
    </I18nProvider>
  </StrictMode>,
)
