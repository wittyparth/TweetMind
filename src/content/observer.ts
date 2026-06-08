import { injectQuoteButton } from './injector'

export type TweetAction = 'quote'

type ObserverCleanup = () => void

const GENERATED_ID_ATTR = 'data-tweetmind-generated-id'

function resolveTweetId(tweet: Element, index: number): string {
  const existingId = tweet.getAttribute('data-tweet-id') ?? tweet.getAttribute('aria-labelledby')
  if (existingId && existingId.length > 0) {
    return existingId
  }

  const generated = tweet.getAttribute(GENERATED_ID_ATTR)
  if (generated && generated.length > 0) {
    return generated
  }

  const fallbackId = `tweetmind-${index}`
  tweet.setAttribute(GENERATED_ID_ATTR, fallbackId)
  return fallbackId
}

export function observeTweetStream(onClick: (tweetId: string, action: TweetAction) => void): ObserverCleanup {
  const scanTweets = () => {
    const tweets = document.querySelectorAll('[data-testid="tweet"]')

    tweets.forEach((tweet, index) => {
      const tweetId = resolveTweetId(tweet, index)
      injectQuoteButton(tweet, () => onClick(tweetId, 'quote'))
    })
  }

  const observer = new MutationObserver(() => {
    scanTweets()
  })

  observer.observe(document.body, { childList: true, subtree: true })
  scanTweets()
  return () => observer.disconnect()
}
