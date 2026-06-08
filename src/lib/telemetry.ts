type TelemetryPayload = Record<string, unknown>

const TELEMETRY_ENDPOINT = 'http://localhost:8000/events/track'

export async function trackEvent(event: string, payload: TelemetryPayload): Promise<void> {
  const body = JSON.stringify({
    event,
    payload,
    timestamp: new Date().toISOString(),
  })

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(TELEMETRY_ENDPOINT, body)
      return
    }

    await fetch(TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body,
      keepalive: true,
    })
  } catch {
    // Telemetry should never block user flows.
  }
}
