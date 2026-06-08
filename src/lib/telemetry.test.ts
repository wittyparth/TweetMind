import { afterEach, describe, expect, it, vi } from 'vitest'

import { trackEvent } from './telemetry'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('trackEvent', () => {
  it('uses sendBeacon when available', async () => {
    const sendBeacon = vi.fn().mockReturnValue(true)
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })

    await trackEvent('reply_opened', { mode: 'reply' })

    expect(sendBeacon).toHaveBeenCalledTimes(1)
  })

  it('falls back to fetch when sendBeacon not available', async () => {
    Object.defineProperty(navigator, 'sendBeacon', { value: undefined, configurable: true })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }))

    await trackEvent('reply_generated', { count: 3 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
