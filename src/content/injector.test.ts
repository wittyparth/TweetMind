import { describe, expect, it, vi } from 'vitest'

import { AI_BUTTON_ATTR, QUOTE_BUTTON_ATTR, injectAiButton, injectQuoteButton } from './injector'

function createTweetElement() {
  const tweet = document.createElement('article')
  tweet.setAttribute('data-testid', 'tweet')

  const actions = document.createElement('div')
  actions.setAttribute('role', 'group')

  const replySlot = document.createElement('div')
  const replyButton = document.createElement('button')
  replyButton.setAttribute('data-testid', 'reply')
  replySlot.appendChild(replyButton)
  actions.appendChild(replySlot)

  tweet.appendChild(actions)

  return { tweet, actions, replySlot }
}

describe('injectAiButton', () => {
  it('injects one button and does not duplicate', () => {
    const onClick = vi.fn()
    const { tweet } = createTweetElement()

    injectAiButton(tweet, onClick)
    injectAiButton(tweet, onClick)

    expect(tweet.querySelectorAll(`[${AI_BUTTON_ATTR}]`)).toHaveLength(1)
  })

  it('inserts button adjacent to reply action when present', () => {
    const onClick = vi.fn()
    const { tweet, replySlot } = createTweetElement()

    injectAiButton(tweet, onClick)

    const button = replySlot.nextElementSibling as HTMLButtonElement | null
    expect(button).not.toBeNull()
    expect(button?.getAttribute('data-tweetmind-ai-button')).toBe('true')
  })

  it('wires click handler to injected button', () => {
    const onClick = vi.fn()
    const { tweet } = createTweetElement()

    injectAiButton(tweet, onClick)
    const button = tweet.querySelector('[data-tweetmind-ai-button]') as HTMLButtonElement | null
    button?.click()

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('does nothing when action bar is missing', () => {
    const onClick = vi.fn()
    const tweet = document.createElement('article')

    injectAiButton(tweet, onClick)

    expect(tweet.querySelector('button')).toBeNull()
  })

  it('injects quote button once and does not duplicate', () => {
    const onClick = vi.fn()
    const { tweet } = createTweetElement()

    injectQuoteButton(tweet, onClick)
    injectQuoteButton(tweet, onClick)

    expect(tweet.querySelectorAll(`[${QUOTE_BUTTON_ATTR}]`)).toHaveLength(1)
  })
})
