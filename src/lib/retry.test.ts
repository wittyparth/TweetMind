import { describe, expect, it, vi } from 'vitest'

import { retryWithJitter } from './retry'

describe('retryWithJitter', () => {
  it('retries until success', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('first failure'))
      .mockResolvedValueOnce('ok')

    const result = await retryWithJitter(fn, { retries: 2, minDelayMs: 1, maxDelayMs: 2 })

    expect(result).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('throws after max retries', async () => {
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('always fails'))

    await expect(retryWithJitter(fn, { retries: 1, minDelayMs: 1, maxDelayMs: 2 })).rejects.toThrow(
      'always fails',
    )
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
