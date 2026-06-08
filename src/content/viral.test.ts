import { describe, expect, it, vi } from 'vitest'

import { attachViralFeature, shouldEnableViralButton } from './viral'

function createComposerWithInput(text = '') {
  const composer = document.createElement('div')
  composer.setAttribute('data-testid', 'tweetmind-viral-composer')

  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.setAttribute('data-testid', 'tweetmind-composer-input')
  composer.appendChild(textArea)

  document.body.appendChild(composer)
  return { composer, textArea }
}

describe('viral helpers', () => {
  it('enables viral button only at 20 chars and above', () => {
    expect(shouldEnableViralButton('1234567890123456789')).toBe(false)
    expect(shouldEnableViralButton('12345678901234567890')).toBe(true)
  })

  it('replaces composer text with selected variant and can restore original', async () => {
    const generate = vi.fn().mockResolvedValue(['v1', 'v2', 'v3'])
    const { composer, textArea } = createComposerWithInput('original raw idea text here')

    const cleanup = attachViralFeature({ composer, generate })

    const button = composer.querySelector('[data-tweetmind-make-viral]') as HTMLButtonElement
    expect(button).not.toBeNull()

    button.click()
    await Promise.resolve()
    await Promise.resolve()

    let select = composer.querySelector('[data-tweetmind-viral-select="v2"]') as HTMLButtonElement | null
    if (!select) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      select = composer.querySelector('[data-tweetmind-viral-select="v2"]') as HTMLButtonElement | null
    }
    expect(select).not.toBeNull()
    select?.click()
    expect(textArea.value).toBe('v2')

    let restore = composer.querySelector('[data-tweetmind-restore-original]') as HTMLButtonElement | null
    if (!restore) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      restore = composer.querySelector('[data-tweetmind-restore-original]') as HTMLButtonElement | null
    }
    expect(restore).not.toBeNull()
    restore?.click()
    expect(textArea.value).toBe('original raw idea text here')

    cleanup()
  })
})
