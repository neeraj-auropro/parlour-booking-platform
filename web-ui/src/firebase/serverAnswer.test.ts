// The shared rule from CX-013 (PR 134): an empty answer from the phone's cache is not an answer.
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { cacheParts, SERVER_WAIT_MS, serverGate } from './serverAnswer'

describe('serverGate', () => {
  let online: MockInstance<() => boolean>
  beforeEach(() => {
    online = vi.spyOn(navigator, 'onLine', 'get')
    vi.useFakeTimers()
  })
  afterEach(() => {
    online.mockRestore()
    vi.useRealTimers()
  })

  it('shows any server answer, and anything from the cache that is not empty', () => {
    const unreachable = vi.fn()
    const gate = serverGate(unreachable)
    expect(gate.shows(true, { fromCache: false })).toBe(true)
    expect(gate.shows(true)).toBe(true) // stores without metadata (tests, REST) count as the server
    expect(gate.shows(false, { fromCache: true })).toBe(true)
    vi.advanceTimersByTime(SERVER_WAIT_MS * 2)
    expect(unreachable).not.toHaveBeenCalled()
  })

  it('offline: an empty answer from the cache is held back and the screen is told at once', () => {
    online.mockReturnValue(false)
    const unreachable = vi.fn()
    expect(serverGate(unreachable).shows(true, { fromCache: true })).toBe(false)
    expect(unreachable).toHaveBeenCalledTimes(1)
  })

  it('"online" with no internet: told after 10 s, once, unless the server answers first', () => {
    online.mockReturnValue(true)
    const unreachable = vi.fn()
    const gate = serverGate(unreachable)
    expect(gate.shows(true, { fromCache: true })).toBe(false)
    expect(gate.shows(true, { fromCache: true })).toBe(false)
    vi.advanceTimersByTime(SERVER_WAIT_MS - 1)
    expect(unreachable).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(unreachable).toHaveBeenCalledTimes(1)

    const answered = vi.fn()
    const gate2 = serverGate(answered)
    gate2.shows(true, { fromCache: true })
    expect(gate2.shows(true, { fromCache: false })).toBe(true)
    vi.advanceTimersByTime(SERVER_WAIT_MS * 2)
    expect(answered).not.toHaveBeenCalled()
  })

  it('once the server has answered, losing the connection never turns a real empty answer into an error', () => {
    // With metadata changes Firestore re-sends the same data marked fromCache when the phone goes offline.
    online.mockReturnValue(false)
    const unreachable = vi.fn()
    const gate = serverGate(unreachable)
    expect(gate.shows(true, { fromCache: false })).toBe(true)
    expect(gate.shows(true, { fromCache: true })).toBe(true)
    vi.advanceTimersByTime(SERVER_WAIT_MS * 2)
    expect(unreachable).not.toHaveBeenCalled()
  })

  it('stop cancels the wait (the screen went away)', () => {
    online.mockReturnValue(true)
    const unreachable = vi.fn()
    const gate = serverGate(unreachable)
    gate.shows(true, { fromCache: true })
    gate.stop()
    vi.advanceTimersByTime(SERVER_WAIT_MS * 2)
    expect(unreachable).not.toHaveBeenCalled()
  })
})

describe('cacheParts', () => {
  it('an answer built from several listeners is from the cache while any of them is', () => {
    const parts = cacheParts()
    expect(parts.meta()).toEqual({ fromCache: false })
    parts.note('a', true)
    parts.note('b', false)
    expect(parts.meta()).toEqual({ fromCache: true })
    parts.note('a', false)
    expect(parts.meta()).toEqual({ fromCache: false })
    parts.note('b', true)
    expect(parts.meta()).toEqual({ fromCache: true })
    parts.forget('b')
    expect(parts.meta()).toEqual({ fromCache: false })
  })
})
