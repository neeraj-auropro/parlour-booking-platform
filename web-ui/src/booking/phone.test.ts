import { describe, expect, it } from 'vitest'
import { checkPhone } from './phone'

describe('phone numbers', () => {
  it('AC-2: valid Indian mobile numbers are accepted in common written forms', () => {
    for (const input of [
      '9876543210',
      '98765 43210',
      '+91 98765 43210',
      '+919876543210',
      '0919876543210',
      '09876543210',
      '98765-43210',
      ' 9876543210 ',
    ]) {
      expect(checkPhone(input), input).toEqual({ ok: true, phone: '9876543210' })
    }
    expect(checkPhone('6000000000')).toEqual({ ok: true, phone: '6000000000' })
  })

  it('AC-2: each wrong form gets an exact message', () => {
    const cases: [string, string][] = [
      ['', 'Enter a 10-digit mobile number.'],
      ['98765', 'Enter a 10-digit mobile number.'],
      ['98765432101', 'Enter a 10-digit mobile number.'],
      ['98765abcde', 'Enter a 10-digit mobile number.'],
      ['5876543210', 'Mobile numbers start with 6, 7, 8 or 9.'],
      ['0123456789', 'Mobile numbers start with 6, 7, 8 or 9.'],
    ]
    for (const [input, message] of cases) expect(checkPhone(input), input).toEqual({ ok: false, message })
  })
})
