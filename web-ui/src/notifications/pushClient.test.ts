// NTF-004: the app's call to the Worker — only when the Worker's address is configured, with her ID token, and never
// in the way of the change itself (fire-and-forget; failures are ignored: the bell already has it).
import { afterEach, describe, expect, it, vi } from 'vitest'

const getIdToken = vi.fn(() => Promise.resolve('id-token'))
vi.mock('../firebase', () => ({ getFirebase: () => ({ auth: { currentUser: { getIdToken } } }) }))
const { requestPush } = await import('./pushClient')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('NTF-004 pushClient', () => {
  it('AC-1: with the Worker configured, posts the booking and kind with her ID token', async () => {
    vi.stubEnv('VITE_WORKER_URL', 'https://worker.example/')
    const fetch = vi.fn(() => Promise.resolve(new Response('{}')))
    vi.stubGlobal('fetch', fetch)
    requestPush('b1', 'confirmed')
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledOnce()
    })
    expect(fetch).toHaveBeenCalledWith('https://worker.example/api/push', {
      method: 'POST',
      headers: { authorization: 'Bearer id-token', 'content-type': 'application/json' },
      body: JSON.stringify({ bookingId: 'b1', kind: 'confirmed' }),
      keepalive: true,
    })
  })

  it('AC-2: not configured → nothing is called; a failing Worker never throws into the app', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('VITE_WORKER_URL', '')
    requestPush('b1', 'confirmed')
    await Promise.resolve()
    expect(fetch).not.toHaveBeenCalled()
    vi.stubEnv('VITE_WORKER_URL', 'https://worker.example')
    expect(() => {
      requestPush('b1', 'confirmed')
    }).not.toThrow()
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledOnce()
    })
  })
})
