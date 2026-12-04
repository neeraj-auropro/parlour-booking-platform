// FND-002 V-1 probe: a deliberately failing test on a throwaway branch. Never merged.
import { expect, it } from 'vitest'

it('V-1 probe: fails on purpose', () => {
  expect(1).toBe(2)
})
