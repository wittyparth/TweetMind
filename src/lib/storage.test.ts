import { describe, expect, it } from 'vitest'
import { getStorageValue, setStorageValue } from './storage'

describe('storage helpers', () => {
  it('returns fallback when key is missing', async () => {
    const value = await getStorageValue('missing_key', 'fallback')
    expect(value).toBe('fallback')
  })

  it('persists value in memory fallback mode', async () => {
    await setStorageValue('unit_key', { enabled: true })
    const value = await getStorageValue('unit_key', { enabled: false })
    expect(value).toEqual({ enabled: true })
  })
})
