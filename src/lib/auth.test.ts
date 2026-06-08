import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearAuthSession, verifySessionWithBackend } from './auth'
import { getStorageValue, setStorageValue } from './storage'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('auth lifecycle', () => {
  it('clears auth session', async () => {
    await setStorageValue('jwt_token', 'token-value')
    await setStorageValue('user_id', 'user-x')

    await clearAuthSession()

    const token = await getStorageValue<string | null>('jwt_token', null)
    const userId = await getStorageValue<string | null>('user_id', null)

    expect(token).toBeNull()
    expect(userId).toBeNull()
  })

  it('verifies session with backend and returns auth state', async () => {
    await setStorageValue('jwt_token', 'free-user-token')

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user_id: 'user_free', is_pro: false }), { status: 200 }),
    )

    const result = await verifySessionWithBackend('http://localhost:8000')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.authenticated).toBe(true)
    expect(result.userId).toBe('user_free')
  })

  it('returns unauthenticated when token missing', async () => {
    await clearAuthSession()

    const result = await verifySessionWithBackend('http://localhost:8000')

    expect(result.authenticated).toBe(false)
  })
})
