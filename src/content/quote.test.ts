import { describe, expect, it, vi } from 'vitest'

import { attachQuoteFeature } from './quote'

function createComposer() {
  const composer = document.createElement('div')
  composer.setAttribute('data-testid', 'tweetmind-quote-composer')

  const textArea = document.createElement('textarea')
  textArea.setAttribute('data-testid', 'tweetmind-composer-input')
  composer.appendChild(textArea)

  document.body.appendChild(composer)
  return { composer, textArea }
}

describe('attachQuoteFeature', () => {
  it('keeps quote panel hidden until generate button is clicked', () => {
    const generate = vi.fn().mockResolvedValue(['Quote one', 'Quote two', 'Quote three'])
    const { composer } = createComposer()

    const cleanup = attachQuoteFeature({ composer, generate })

    expect(composer.querySelector('[data-tweetmind-quote-root]')).toBeNull()

    cleanup()
  })

  it('injects generate quote button once and fills composer on variant selection', async () => {
    const generate = vi.fn().mockResolvedValue(['Quote one', 'Quote two', 'Quote three'])
    const { composer, textArea } = createComposer()

    const cleanup = attachQuoteFeature({ composer, generate })

    const button = composer.querySelector('[data-tweetmind-generate-quote]') as HTMLButtonElement
    expect(button).not.toBeNull()

    button.click()
    await Promise.resolve()
    await Promise.resolve()

    let selectButton = composer.querySelector('[data-tweetmind-quote-select="Quote two"]') as HTMLButtonElement | null
    if (!selectButton) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      selectButton = composer.querySelector('[data-tweetmind-quote-select="Quote two"]') as HTMLButtonElement | null
    }

    expect(selectButton).not.toBeNull()
    selectButton?.click()

    expect(textArea.value).toBe('Quote two')

    cleanup()
  })

  it('cleans up injected container on cleanup', () => {
    const generate = vi.fn().mockResolvedValue(['a', 'b', 'c'])
    const { composer } = createComposer()
    const cleanup = attachQuoteFeature({ composer, generate })

    cleanup()

    expect(composer.querySelector('[data-tweetmind-quote-root]')).toBeNull()
  })
})
