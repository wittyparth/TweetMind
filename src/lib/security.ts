export function sanitizePrompt(input: string): string {
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/[{}$`\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 800)
}

export function redactApiKey(apiKey: string): string {
  if (!apiKey) {
    return ''
  }

  if (apiKey.length <= 8) {
    return '****'
  }

  return `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}`
}
