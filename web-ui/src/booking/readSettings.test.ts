import { describe, expect, it } from 'vitest'
import { readSettings } from './readSettings'
import { rulesForCustomers } from './requestRules'

describe('readSettings', () => {
  it('audit 12: a stored window longer than 60 days reads as 60, the most customers are offered, so the rules text matches', () => {
    const settings = readSettings((f) => (f === 'rules' ? { windowDays: 90, minNoticeHours: 2 } : undefined))
    expect(settings.rules.windowDays).toBe(60)
    expect(rulesForCustomers(settings.rules)[0]).toBe('Book at least 2 hours ahead, up to 60 days.')
    expect(readSettings((f) => (f === 'rules' ? { windowDays: 60 } : undefined)).rules.windowDays).toBe(60)
    expect(readSettings((f) => (f === 'rules' ? { windowDays: 366 } : undefined)).rules.windowDays).toBe(14)
  })
})
