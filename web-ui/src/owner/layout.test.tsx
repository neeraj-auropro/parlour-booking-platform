// ADM-006: the owner screens use the wider space on tablet and laptop. jsdom has no layout, so these tests check the
// class contract (what the CSS is told to do); e2e/owner-wide.spec.ts checks the real boxes at 768 and 1280 px.
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { TabBar } from '../app/TabBar'
import { OwnerLayout } from './OwnerLayout'

afterEach(cleanup)

function owner(at = '/owner/requests') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <OwnerLayout />
    </MemoryRouter>,
  )
}

const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

/** The phone markup: every wide-screen addition taken out (`wide:*` classes, `min-w-0`, the `data-shell` hook). */
function phoneMarkup(html: string): string {
  return html.replace(/ data-shell="[^"]*"/g, '').replace(/class="([^"]*)"/g, (_, c: string) => {
    const kept = c
      .split(/\s+/)
      .filter((k) => k && !k.startsWith('wide:') && k !== 'min-w-0')
      .join(' ')
    return `class="${kept}"`
  })
}

describe('ADM-006 owner wide layout', () => {
  it('AC-1: at 768 px and wider the owner nav is a side column with the same four destinations', () => {
    const { container } = owner('/owner/requests')
    const navs = screen.getAllByRole('navigation', { name: 'Owner' })
    expect(navs).toHaveLength(1)
    const nav = navs[0]
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Today', 'Requests', 'Calendar', 'Settings'])
    expect(within(nav).getByRole('link', { name: 'Requests' })).toHaveAttribute('aria-current', 'page')
    // the same element becomes a sticky, full-height left column (and stops being a fixed bottom bar)
    expect(classes(nav)).toEqual(
      expect.arrayContaining([
        'wide:sticky',
        'wide:top-0',
        'wide:h-dvh',
        'wide:w-nav',
        'wide:border-t-0',
        'wide:border-r',
        'wide:col-start-1',
        'wide:row-start-1',
      ]),
    )
    // links stack vertically and keep a 44 px+ target
    for (const l of links) expect(classes(l)).toEqual(expect.arrayContaining(['min-h-tap', 'wide:flex-none']))
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('data-shell', 'owner')
    expect(classes(root)).toEqual(expect.arrayContaining(['wide:grid', 'wide:max-w-none']))
  })

  it('AC-2: the content column fills the space beside the nav up to the owner maximum', () => {
    owner()
    const main = screen.getByRole('main')
    expect(classes(main)).toEqual(
      expect.arrayContaining(['min-w-0', 'wide:max-w-owner', 'wide:px-6', 'wide:col-start-2']),
    )
  })

  it('AC-4: below 768 px the owner layout is exactly as before', () => {
    const { container } = owner('/owner/requests')
    expect(phoneMarkup(container.innerHTML)).toMatchInlineSnapshot(
      `"<div data-area="owner-area" class="mx-auto min-h-screen max-w-content bg-bg text-ink"><header class="flex min-h-tap justify-end px-2 pt-2"><a aria-busy="false" aria-label="Notifications" class="relative inline-flex min-h-tap min-w-tap items-center justify-center rounded-round text-ink" href="/owner/notifications" data-discover="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"></path></svg></a></header><main class="flex flex-col gap-4 px-4 pb-above-tabbar"><div aria-live="polite" data-testid="offline-notice"></div></main><nav aria-label="Owner" class="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface"><div class="mx-auto flex max-w-content px-1 pt-1 pb-safe"><a class="min-h-tap flex flex-1 items-center justify-center text-small text-muted" href="/owner" data-discover="true">Today</a><a aria-current="page" class="min-h-tap flex flex-1 items-center justify-center text-small font-semibold text-primary" href="/owner/requests" data-discover="true">Requests</a><a class="min-h-tap flex flex-1 items-center justify-center text-small text-muted" href="/owner/calendar" data-discover="true">Calendar</a><a class="min-h-tap flex flex-1 items-center justify-center text-small text-muted" href="/owner/settings" data-discover="true">Settings</a></div></nav></div>"`,
    )
  })

  it('AC-4 / V-2: the customer tab bar is unchanged and has no wide-screen class', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/menu']}>
        <TabBar
          label="Main"
          tabs={[
            { to: '/', label: 'Home', end: true },
            { to: '/menu', label: 'Menu' },
          ]}
        />
      </MemoryRouter>,
    )
    expect(container.innerHTML).not.toContain('wide:')
    expect(container.innerHTML).toMatchInlineSnapshot(
      `"<nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface"><div class="mx-auto flex max-w-content px-1 pt-1 pb-safe"><a class="min-h-tap flex flex-1 items-center justify-center text-small text-muted" href="/" data-discover="true">Home</a><a aria-current="page" class="min-h-tap flex flex-1 items-center justify-center text-small font-semibold text-primary" href="/menu" data-discover="true">Menu</a></div></nav>"`,
    )
  })
})
