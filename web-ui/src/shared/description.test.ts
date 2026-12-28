// CX-002 V-1: a stored description counts only when it has text, so the menu never shows an empty line.
import { describe, expect, it } from 'vitest'
import { descriptionOf } from './description'

describe('descriptionOf', () => {
  it('V-1: keeps text, and drops blanks, spaces only and other types', () => {
    expect(descriptionOf('Cleanses and brightens.')).toEqual({ description: 'Cleanses and brightens.' })
    for (const blank of ['', '   ', undefined, null, 120, true, ['a']])
      expect(descriptionOf(blank)).toEqual({})
  })
})
