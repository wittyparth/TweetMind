const EXTENSION_CONTEXT_RECOVERY_MESSAGE =
  'TweetMind was updated or reloaded. Refresh this X tab once, then open AI again.'

function normalizeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || ''
  if (typeof error === 'string') return error
  return ''
}

export function isExtensionContextInvalidatedError(error: unknown): boolean {
  const message = normalizeErrorMessage(error).toLowerCase()
  return (
    message.includes('extension context invalidated') ||
    message.includes('context invalidated') ||
    message.includes('receiving end does not exist') ||
    message.includes('message port closed before a response')
  )
}

export function toUserFriendlyRuntimeError(error: unknown, fallback = 'Something went wrong'): string {
  if (isExtensionContextInvalidatedError(error)) {
    return EXTENSION_CONTEXT_RECOVERY_MESSAGE
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  if (typeof error === 'string' && error.trim()) {
    return error
  }

  return fallback
}

export function ensureExtensionContextActive(): void {
  try {
    if (typeof chrome === 'undefined') return
    if (!chrome.runtime?.id) {
      throw new Error('Extension context invalidated')
    }
  } catch {
    throw new Error(EXTENSION_CONTEXT_RECOVERY_MESSAGE)
  }
}
