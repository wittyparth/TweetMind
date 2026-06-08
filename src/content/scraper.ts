export type ScrapedComment = {
  text: string
  likes: number
}

function parseLikeCount(rawValue: string | null | undefined) {
  if (!rawValue) {
    return 0
  }

  const digits = rawValue.replace(/[^0-9]/g, '')
  return Number.parseInt(digits || '0', 10)
}

export function scrapeTweetText(tweetElement: Element) {
  return tweetElement.querySelector('[data-testid="tweetText"]')?.textContent?.trim() ?? ''
}

export function scrapeTopComments(limit = 5): ScrapedComment[] {
  return Array.from(document.querySelectorAll('[data-testid="tweet"]'))
    .map((tweet) => {
      const text = tweet.querySelector('[data-testid="tweetText"]')?.textContent?.trim() ?? ''
      const likes = parseLikeCount(tweet.querySelector('[data-testid="like"]')?.textContent)
      return { text, likes }
    })
    .filter((item) => item.text.length > 0)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, limit)
}
