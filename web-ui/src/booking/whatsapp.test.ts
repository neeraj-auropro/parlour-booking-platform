import { describe, expect, it } from 'vitest'
import { whatsappLink, whatsappNumber } from './whatsapp'

describe('WhatsApp click-to-chat links', () => {
  it('V-1: names with symbols are encoded and never break the link', () => {
    const text = 'Hello Sneha & Co #1 ?x=y+50% / done\nनमस्ते తెలుగు 💅'
    const link = whatsappLink('9876543210', text)
    expect(link).not.toBeNull()
    const url = new URL(link ?? '')
    expect(url.origin).toBe('https://wa.me')
    expect(url.pathname).toBe('/919876543210')
    expect(url.hash).toBe('')
    expect([...url.searchParams.keys()]).toEqual(['text'])
    expect(url.searchParams.get('text')).toBe(text)
    // Spaces as %20, not "+", which some WhatsApp versions show literally.
    expect(link).not.toContain('+')
  })

  it('a number saved the Indian way gets +91; a full international number is kept', () => {
    expect(whatsappNumber('9876543210')).toBe('919876543210')
    expect(whatsappNumber('98765 43210')).toBe('919876543210')
    expect(whatsappNumber('098765 43210')).toBe('919876543210')
    expect(whatsappNumber('+91 98765 43210')).toBe('919876543210')
    expect(whatsappNumber('919876543210')).toBe('919876543210')
    expect(whatsappNumber('+44 7700 900123')).toBe('447700900123')
  })

  it('no usable number means no link', () => {
    expect(whatsappNumber('')).toBeNull()
    expect(whatsappNumber('12345')).toBeNull()
    expect(whatsappLink('', 'Hello')).toBeNull()
  })
})
