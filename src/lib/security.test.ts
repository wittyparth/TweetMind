import { describe, expect, it } from 'vitest'

import { redactApiKey, sanitizePrompt } from './security'

describe('security helpers', () => {
  it('sanitizes dangerous prompt characters and trims length', () => {
    const payload = sanitizePrompt('<script>alert(1)</script> '.repeat(300))
    expect(payload).not.toContain('<script>')
    expect(payload.length).toBeLessThanOrEqual(800)
  })

  it('redacts api key for logs', () => {
    expect(redactApiKey('sk-1234567890abcdef')).toBe('sk-1...cdef')
    expect(redactApiKey('')).toBe('')
  })
})
