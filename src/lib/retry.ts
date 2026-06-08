type RetryOptions = {
  retries: number
  minDelayMs: number
  maxDelayMs: number
}

function randomDelay(minDelayMs: number, maxDelayMs: number): number {
  const span = Math.max(maxDelayMs - minDelayMs, 0)
  return minDelayMs + Math.floor(Math.random() * (span + 1))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export async function retryWithJitter<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  let attempt = 0

  while (attempt <= options.retries) {
    try {
      return await fn()
    } catch (error) {
      if (attempt >= options.retries) {
        throw error
      }

      const delay = randomDelay(options.minDelayMs, options.maxDelayMs)
      await sleep(delay)
      attempt += 1
    }
  }

  throw new Error('retryWithJitter exhausted unexpectedly')
}
