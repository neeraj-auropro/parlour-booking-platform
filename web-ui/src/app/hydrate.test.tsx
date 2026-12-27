// Opening a lazy page straight from its URL (a shared link, a reload): until its chunk arrives the router has nothing
// to draw. Every top-level route gives it a loading state, so there is no blank screen and no React Router
// "No `HydrateFallback` element" warning. (Its own file: React Router warns only once per module load.)
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import { signedInOwner } from '../test/fakeAuth'
import { routes } from './routes'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('opening a lazy page from its URL', () => {
  for (const path of ['/gallery', '/owner/calendar']) {
    it(`shows a loading state, not a blank screen, while ${path} loads`, async () => {
      const warn = vi.spyOn(console, 'warn')
      const router = createMemoryRouter(routes, { initialEntries: [path] })
      render(
        <AuthBackendContext.Provider value={signedInOwner()}>
          <RouterProvider router={router} />
        </AuthBackendContext.Provider>,
      )
      expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
      // A customer screen keeps its frame while it loads (content area and tab bar), so nothing jumps when the page
      // arrives. Owner screens show nothing of the owner layout until the role check has passed (ACC-001).
      if (!path.startsWith('/owner')) {
        expect(screen.getByRole('main')).toContainElement(screen.getByRole('status', { name: 'Loading' }))
        expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
      }
      await vi.waitFor(
        () => {
          expect(router.state.initialized).toBe(true)
        },
        { timeout: 10_000 },
      )
      expect(warn.mock.calls.flat().join(' ')).not.toMatch(/HydrateFallback/)
    })
  }
  it('every top-level route has a hydrate fallback', () => {
    for (const route of routes) expect(route.hydrateFallbackElement, route.path).toBeTruthy()
  })
})
