import { afterEach, describe, expect, it, vi } from 'vitest'

import { observeTweetStream } from './observer'

function buildTweet(tweetId?: string) {
  const tweet = document.createElement('article')
  tweet.setAttribute('data-testid', 'tweet')

  if (tweetId) {
    tweet.setAttribute('data-tweet-id', tweetId)
  }

  const actions = document.createElement('div')
  actions.setAttribute('role', 'group')
  tweet.appendChild(actions)
  return tweet
}

async function waitForMutation() {
  await Promise.resolve()
  await Promise.resolve()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('observeTweetStream', () => {
  it('injects buttons for tweets that already exist before observer starts', () => {
    const tweet = buildTweet('tweet-existing')
    document.body.appendChild(tweet)

    const disconnect = observeTweetStream(vi.fn())

    expect(tweet.querySelector('[data-tweetmind-quote-button]')).not.toBeNull()
    disconnect()
  })

  it('injects button once per tweet and avoids duplicates across mutations', async () => {
    const onClick = vi.fn()
    const disconnect = observeTweetStream(onClick)

    const tweet = buildTweet('tweet-1')
    document.body.appendChild(tweet)
    await waitForMutation()

    const quoteCountAfterFirstMutation = tweet.querySelectorAll('[data-tweetmind-quote-button]').length
    expect(quoteCountAfterFirstMutation).toBe(1)

    const wrapper = document.createElement('div')
    document.body.appendChild(wrapper)
    await waitForMutation()

    const quoteCountAfterSecondMutation = tweet.querySelectorAll('[data-tweetmind-quote-button]').length
    expect(quoteCountAfterSecondMutation).toBe(1)

    disconnect()
  })

  it('invokes callback with stable generated id when tweet lacks native id', async () => {
    const onClick = vi.fn()
    const disconnect = observeTweetStream(onClick)

    const tweet = buildTweet()
    document.body.appendChild(tweet)
    await waitForMutation()

    const button = tweet.querySelector('[data-tweetmind-quote-button]') as HTMLButtonElement | null
    button?.click()

    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick.mock.calls[0]?.[0]).toMatch(/^tweetmind-/)
    expect(onClick.mock.calls[0]?.[1]).toBe('quote')

    disconnect()
  })

  it('injects quote button on non-details pages as well', async () => {
    const onClick = vi.fn()
    const disconnect = observeTweetStream(onClick)

    const tweet = buildTweet('tweet-3')
    document.body.appendChild(tweet)
    await waitForMutation()

    expect(tweet.querySelector('[data-tweetmind-quote-button]')).not.toBeNull()

    disconnect()
  })

  it('stops observing and injecting after cleanup', async () => {
    const onClick = vi.fn()
    const disconnect = observeTweetStream(onClick)

    disconnect()

    const tweet = buildTweet('tweet-2')
    document.body.appendChild(tweet)
    await waitForMutation()

    expect(tweet.querySelector('[data-tweetmind-ai-button]')).toBeNull()
    expect(onClick).toHaveBeenCalledTimes(0)
  })
})
