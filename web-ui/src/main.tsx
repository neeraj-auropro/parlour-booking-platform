import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppErrorBoundary } from './app/AppErrorBoundary'
import { routes } from './app/routes'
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

const router = createBrowserRouter(routes)

createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <RouterProvider router={router} />
    </AppErrorBoundary>
  </StrictMode>,
)
