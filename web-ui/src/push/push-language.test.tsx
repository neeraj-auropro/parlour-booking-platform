// LNG-002 group D: the push offer on the booking status page in Telugu, in each of its states.
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { translate } from '../i18n/catalogue'
import { englishLeft, renderInLanguage } from '../test/telugu'
import { PushBackendContext, type PushBackend, type PushSupport } from './pushBackend'
import { PushOffer } from './PushOffer'

/** The iPhone's own menu names, shown as an English-language iPhone shows them (LNG-002 plan point 8). */
const IPHONE_MENU = ['Add to Home Screen', 'Share']

function fakePush(support: PushSupport, answer: NotificationPermission = 'granted'): PushBackend {
  return {
    support: () => support,
    permission: () => 'default',
    request: vi.fn(() => Promise.resolve(answer)),
  }
}
const show = (backend: PushBackend) =>
  renderInLanguage(
    'te',
    <PushBackendContext.Provider value={backend}>
      <PushOffer />
    </PushBackendContext.Provider>,
  )
type Key = Parameters<typeof translate>[1]
const te = (k: Key) => translate('te', k)

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('LNG-002 push offer in Telugu', () => {
  it('AC-1: the offer and its "allowed" result are in Telugu', async () => {
    const { container } = show(fakePush('supported'))
    const card = screen.getByRole('region', { name: te('push.offer.title') })
    expect(card).toHaveTextContent(te('push.offer.text'))
    expect(within(card).getByRole('button', { name: te('push.notNow') })).toBeInTheDocument()
    expect(englishLeft(container)).toEqual([])
    await userEvent.setup().click(within(card).getByRole('button', { name: te('push.turnOn') }))
    expect(screen.getByRole('status')).toHaveTextContent(te('push.allowed'))
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: the "blocked" result is in Telugu', async () => {
    const { container } = show(fakePush('supported', 'denied'))
    await userEvent.setup().click(screen.getByRole('button', { name: te('push.turnOn') }))
    expect(screen.getByRole('status')).toHaveTextContent(te('push.blocked'))
    expect(englishLeft(container)).toEqual([])
  })

  it('AC-1: the iPhone steps are in Telugu (the iPhone menu names as the phone shows them)', () => {
    const { container } = show(fakePush('ios-browser'))
    const card = screen.getByRole('region', { name: te('push.ios.title') })
    expect(card).toHaveTextContent(te('push.ios.intro'))
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((s) => s.textContent),
    ).toEqual([te('push.ios.step1'), te('push.ios.step2'), te('push.ios.step3')])
    expect(within(card).getByRole('button', { name: te('common.gotIt') })).toBeInTheDocument()
    expect(englishLeft(container, IPHONE_MENU)).toEqual([])
  })
})
