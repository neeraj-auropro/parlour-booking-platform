// LNG-002 group D: the bell, the notifications list and page in Telugu. The bell and list also serve the owner, whose
// area stays English (LNG-001 FixedLanguage), so their keys are shared (common.*). Item titles are LNG-004's
// (notices.ts TITLES): they stay English until then and are listed here as allowed data.
import { act, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import { FixedLanguage } from '../i18n/I18nProvider'
import { fakeAuth } from '../test/fakeAuth'
import { englishLeft, renderInLanguage } from '../test/telugu'
import { Bell } from './Bell'
import { BellStoreContext, type BellData, type BellItem, type BellStore } from './bellStore'
import { NotificationsList } from './NotificationsList'
import NotificationsPage from './NotificationsPage'
import { agoLabel, NOTICE_KINDS, noticeTitle, noticeWhen } from './notices'

function fakeBells() {
  // the bell and the list may watch the same bell at once
  const watchers = new Map<string, Set<{ cb: (d: BellData) => void; onError: () => void }>>()
  const each = (bell: string, f: (w: { cb: (d: BellData) => void; onError: () => void }) => void) => {
    act(() => {
      for (const w of watchers.get(bell) ?? []) f(w)
    })
  }
  const store: BellStore & { emit: (bell: string, d: BellData) => void; fail: (bell: string) => void } = {
    watch(bell, cb, onError) {
      const w = { cb, onError }
      const set = watchers.get(bell) ?? new Set()
      set.add(w)
      watchers.set(bell, set)
      return () => {
        set.delete(w)
      }
    },
    emit: (bell, d) => {
      each(bell, (w) => {
        w.cb(d)
      })
    },
    fail: (bell) => {
      each(bell, (w) => {
        w.onError()
      })
    },
    markRead: () => Promise.resolve(),
  }
  return store
}

const NOW = new Date()
const item = (id: string, kind: BellItem['kind'], minutesAgo: number, read = false): BellItem => ({
  id: `${id}_${kind}`,
  bookingId: id,
  kind,
  date: '2026-12-26',
  start: '16:30',
  at: new Date(NOW.getTime() - minutesAgo * 60_000),
  read,
})
/** Item titles: LNG-004 (bell and push messages), English until then. */
const TITLES = NOTICE_KINDS.map(noticeTitle)

type Key = Parameters<typeof translate>[1]
const te = (k: Key, p?: Record<string, string | number>) => translate('te', k, p)

function show(ui: React.ReactNode, store: BellStore = fakeBells()) {
  const auth = fakeAuth()
  const router = createMemoryRouter([{ path: '/', element: ui }])
  const view = renderInLanguage(
    'te',
    <AuthBackendContext.Provider value={auth}>
      <BellStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </BellStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { ...view, auth }
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('LNG-002 bell and notifications in Telugu', () => {
  it('AC-1: the bell is named in Telugu, with the unread count', () => {
    const store = fakeBells()
    const { container } = show(<Bell bell="c1" to="/notifications" />, store)
    store.emit('c1', { items: [], unread: 0 })
    const bell = screen.getByRole('link', { name: te('common.notifications.openLabel') })
    store.emit('c1', { items: [], unread: 3 })
    expect(bell).toHaveAccessibleName(te('common.notifications.unreadLabel', { count: 3 }))
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: the list loading, error and empty states are in Telugu', () => {
    const store = fakeBells()
    const { container } = show(<NotificationsList bell="c1" audience="customer" />, store)
    expect(screen.getByRole('status', { name: te('common.loading') })).toBeInTheDocument()
    store.fail('c1')
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(te('common.notifications.loadFailed'))
    expect(alert).toHaveTextContent(te('common.retryHint'))
    expect(englishLeft(container)).toEqual([])
    store.emit('c1', { items: [], unread: 0 })
    expect(screen.getByRole('heading', { name: te('common.notifications.empty') })).toBeInTheDocument()
    expect(screen.getByText(te('notifications.emptyText'))).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: items show the day, time, "x min ago" and New in Telugu', () => {
    const store = fakeBells()
    const { container } = show(<NotificationsList bell="c1" audience="customer" />, store)
    store.emit('c1', { items: [item('b2', 'confirmed', 5), item('b1', 'suggested', 0, true)], unread: 1 })
    const rows = screen.getAllByRole('listitem')
    const f = formatter('te')
    const when = te('common.notifications.when', { date: f.date('2026-12-26'), time: f.time('16:30') })
    expect(rows[0]).toHaveTextContent(when)
    expect(within(rows[0]).getByText(te('common.ago.minutes', { count: 5 }))).toBeInTheDocument()
    expect(within(rows[0]).getByText(te('common.notifications.new'))).toBeInTheDocument()
    expect(within(rows[1]).getByText(te('common.ago.justNow'))).toBeInTheDocument()
    expect(englishLeft(container, TITLES)).toEqual([])
  })

  it('AC-1: the notifications page is in Telugu', () => {
    const { container, auth } = show(<NotificationsPage />)
    expect(screen.getByRole('heading', { level: 1, name: te('notifications.title') })).toBeInTheDocument()
    act(() => {
      auth.emit(null)
    })
    expect(screen.getByRole('heading', { name: te('common.notifications.empty') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: in the owner area (held in English) the shared bell and list stay English', () => {
    const store = fakeBells()
    show(
      <FixedLanguage lang="en">
        <Bell bell="owner" to="/owner/notifications" />
        <NotificationsList bell="owner" audience="owner" />
      </FixedLanguage>,
      store,
    )
    store.emit('owner', { items: [item('b1', 'requested', 3)], unread: 1 })
    expect(screen.getByRole('link', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('Sat 26 Dec · 4:30 PM')
    expect(screen.getByRole('listitem')).toHaveTextContent('3 min ago')
  })

  it('AC-1 (exception): bell item titles stay English until LNG-004 translates messages; the words around them are Telugu', () => {
    const store = fakeBells()
    show(<NotificationsList bell="c1" audience="customer" />, store)
    store.emit('c1', { items: [item('b1', 'confirmed', 2)], unread: 1 })
    expect(screen.getByRole('listitem')).toHaveTextContent(noticeTitle('confirmed'))
  })

  it('V-2: the unread count and "x min ago" / "x h ago" use the right plural forms in both languages', () => {
    const ago = (min: number, lang: 'en' | 'te') =>
      agoLabel(new Date(NOW.getTime() - min * 60_000), NOW, lang)
    expect([ago(1, 'en'), ago(5, 'en'), ago(60, 'en'), ago(180, 'en')]).toEqual([
      '1 min ago',
      '5 min ago',
      '1 h ago',
      '3 h ago',
    ])
    expect(ago(1, 'te')).toBe(translate('te', 'common.ago.minutes', { count: 1 }))
    expect(ago(1, 'te')).toContain('1')
    expect(ago(5, 'te')).toContain('5')
    expect(ago(1, 'te').replace('1', '')).not.toBe(ago(5, 'te').replace('5', ''))
    expect(ago(60, 'te').replace('1', '')).not.toBe(ago(180, 'te').replace('3', ''))
    expect(ago(0, 'te')).toBe(te('common.ago.justNow'))
    expect(agoLabel(null, NOW, 'te')).toBe(te('common.ago.justNow'))
    expect(ago(3 * 24 * 60, 'en')).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/)
    expect(ago(3 * 24 * 60, 'te')).not.toMatch(/[A-Za-z]{3}/)
    const one = te('common.notifications.unreadLabel', { count: 1 })
    const three = te('common.notifications.unreadLabel', { count: 3 })
    expect(one.replace('1', '')).not.toBe(three.replace('3', ''))
    expect(translate('en', 'common.notifications.unreadLabel', { count: 1 })).toBe('Notifications, 1 unread')
    expect(translate('en', 'common.notifications.unreadLabel', { count: 3 })).toBe('Notifications, 3 unread')
    // pushes built in the Worker keep calling noticeWhen without a language: English as before
    expect(noticeWhen({ date: '2026-12-26', start: '16:30' })).toBe('Sat 26 Dec · 4:30 PM')
    expect(noticeWhen({ date: '2026-12-26', start: '16:30' }, 'te')).not.toMatch(/[A-Za-z]{3}/)
  })
})
