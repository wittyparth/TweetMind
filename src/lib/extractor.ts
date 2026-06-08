// ── Tweet Extractor — types & DOM helpers ──────────────────────────────────

export interface TweetMedia {
  type: 'image' | 'video' | 'gif'
  url: string          // direct media URL (image/gif) or poster for video
  tweetUrl: string     // permalink — used to open/download video manually
  downloadable: boolean
}

/**
 * A fully-extracted tweet including any nested quoted tweet.
 * `quoted_tweet` carries the FULL extracted data of the quoted tweet,
 * not just a URL, so you can see all its stats inline.
 */
export interface ExtractedTweet {
  id: string
  url: string
  date: string            // ISO-8601
  text: string
  author_name: string
  author_handle: string
  is_retweet: boolean
  is_reply: boolean
  is_quote: boolean
  is_pinned: boolean

  // Engagement stats
  likes: number
  retweets: number
  quotes: number
  replies: number
  impressions: number
  bookmarks: number
  views: number           // alias for impressions

  // Media
  media: TweetMedia[]

  // Reply context
  reply_to_handle: string | null

  // Quoted tweet — full object (not just a URL)
  quoted_tweet: QuotedTweetSnapshot | null
}

/**
 * Embedded snapshot of a quoted tweet.
 */
export interface QuotedTweetSnapshot {
  id: string
  url: string
  date: string
  text: string
  author_name: string
  author_handle: string
  likes: number
  retweets: number
  quotes: number
  replies: number
  impressions: number
  media: TweetMedia[]
}

/**
 * Extracted Top-Level Profile Metadata
 */
export interface ProfileStats {
  name: string
  bio: string
  followers: number
  following: number
}

export interface ExtractorConfig {
  username: string
  limit: number
  fromDate: string | null   // YYYY-MM-DD or null
  toDate: string | null
  includePinned: boolean
  mediaOnly: boolean
  includeOriginal: boolean
  includeReplies: boolean
  includeRetweets: boolean
  includeQuotes: boolean
  scrollDelayMs: number
}

export const DEFAULT_EXTRACTOR_CONFIG: ExtractorConfig = {
  username: '',
  limit: 200,
  fromDate: null,
  toDate: null,
  includePinned: true,
  mediaOnly: false,
  includeOriginal: true,
  includeReplies: false,
  includeRetweets: false,
  includeQuotes: true,
  scrollDelayMs: 1200,
}

// ── Stat parsing ──────────────────────────────────────────────────────────

/**
 * Parses "1.2K", "12", "1.5M" → integer.
 */
export function parseStatText(text: string): number {
  if (!text || text.trim() === '') return 0
  const clean = text.replace(/,/g, '').trim()
  const num = parseFloat(clean)
  if (isNaN(num)) return 0
  if (clean.endsWith('K') || clean.endsWith('k')) return Math.round(num * 1_000)
  if (clean.endsWith('M') || clean.endsWith('m')) return Math.round(num * 1_000_000)
  return Math.round(num)
}

/**
 * Extracts aria-label stat value, e.g. "1,234 Likes" → 1234.
 */
export function extractAriaCount(ariaLabel: string | null, keyword: string): number {
  if (!ariaLabel) return 0
  const lower = ariaLabel.toLowerCase()
  if (!lower.includes(keyword.toLowerCase())) return 0
  const match = ariaLabel.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
  if (!match) return 0
  return parseStatText(match[1])
}

// ── DOM parsing —  runs inside the content script ──────────────────────────

/**
 * Given a tweet article element, returns the full ExtractedTweet.
 * Returns null if the node cannot be parsed.
 */
export function parseTweetNode(
  article: Element,
  currentHandle: string
): ExtractedTweet | null {
  try {
    // ── URL / ID ─────────────────────────────────────────────────────────
    const linkEl = article.querySelector('a[href*="/status/"]') as HTMLAnchorElement | null
    if (!linkEl) return null
    const href = linkEl.href
    const statusMatch = href.match(/\/status\/(\d+)/)
    if (!statusMatch) return null
    const id = statusMatch[1]
    const urlPathname = new URL(href).pathname
    const url = `https://x.com${urlPathname}`
    const urlHandle = urlPathname.split('/')[1] || currentHandle

    // ── is_pinned ────────────────────────────────────────────────────────
    const is_pinned = !!article.querySelector('[data-testid="socialContext"]')?.textContent?.toLowerCase().includes('pinned')

    // ── is_retweet ───────────────────────────────────────────────────────
    const socialCtx = article.querySelector('[data-testid="socialContext"]')?.textContent || ''
    const is_retweet = socialCtx.toLowerCase().includes('reposted') || socialCtx.toLowerCase().includes('retweeted')

    // ── author ───────────────────────────────────────────────────────────
    // For retweets the displayed author is the original, handle via UserName
    const userNameEl = article.querySelector('[data-testid="User-Name"]')
    let author_name = ''
    let author_handle = currentHandle

    if (userNameEl) {
      const spans = userNameEl.querySelectorAll('span')
      const displayName = spans[0]?.textContent?.trim() || ''
      let handle = ''
      spans.forEach(s => {
        if (s.textContent?.startsWith('@')) handle = s.textContent.trim().replace('@', '')
      })
      // Fallback: look for href
      if (!handle) {
        const aEl = userNameEl.querySelector('a[href^="/"]') as HTMLAnchorElement | null
        if (aEl) handle = aEl.getAttribute('href')?.replace('/', '') || currentHandle
      }
      author_name = displayName
      author_handle = handle || urlHandle
    } else {
      author_handle = urlHandle
    }

    // ── date ─────────────────────────────────────────────────────────────
    const timeEl = article.querySelector('time')
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString()

    // ── text ─────────────────────────────────────────────────────────────
    const tweetTextEl = article.querySelector('[data-testid="tweetText"]')
    const text = tweetTextEl?.textContent?.trim() || ''

    // ── is_reply ──────────────────────────────────────────────────────────
    // Method 1: social context text (X's main structure for "Replying to")
    const socialCtxText = article.querySelector('[data-testid="socialContext"]')?.textContent || ''
    const replyingToCtx = socialCtxText.toLowerCase().includes('replying')

    // Method 2: "Replying to @handle" text node appearing above tweet text
    const allArticleSpans = Array.from(article.querySelectorAll('span'))
    const hasReplyingToText = allArticleSpans.some(
      (s) => s.textContent?.toLowerCase().trim() === 'replying to'
    )

    const is_reply = replyingToCtx || hasReplyingToText
    // NOTE: we do NOT use text.startsWith('@') — that's wrong, many original tweets
    // mention someone at the start without being replies.

    let reply_to_handle: string | null = null
    if (is_reply) {
      // Find the @handle link in the "Replying to" header
      const replyHeaderLinks = article.querySelectorAll('a[href^="/"]')
      for (const a of Array.from(replyHeaderLinks)) {
        const href = (a as HTMLAnchorElement).getAttribute('href') || ''
        if (href.startsWith('/') && !href.includes('/status/') && !href.includes('i/')) {
          reply_to_handle = href.replace('/', '')
          break
        }
      }
    }

    // ── stats ────────────────────────────────────────────────────────────
    const getGroupStat = (testId: string): number => {
      const btn = article.querySelector(`[data-testid="${testId}"]`)
      if (!btn) return 0
      const aria = btn.getAttribute('aria-label') || ''
      const innerText = btn.textContent?.trim() || ''
      // Prefer aria-label number
      const ariaMatch = aria.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
      if (ariaMatch) return parseStatText(ariaMatch[1])
      return parseStatText(innerText)
    }

    const replies_count = getGroupStat('reply')
    const retweets = getGroupStat('retweet')
    const likes = getGroupStat('like')
    const bookmarks = getGroupStat('bookmark')

    // Quotes — X renders quote count inconsistently; try all known patterns
    let quotes = 0
    // Method 1: direct href to quote retweet page
    article.querySelectorAll('a[href*="/retweets/with_comments"]').forEach((a) => {
      const t = (a as HTMLAnchorElement).textContent?.trim() || ''
      if (t) quotes = Math.max(quotes, parseStatText(t))
    })
    // Method 2: aria-label on any element containing "quote" + a number
    if (!quotes) {
      article.querySelectorAll('[aria-label]').forEach((el) => {
        const aria = el.getAttribute('aria-label') || ''
        if (/\d.*quote/i.test(aria) || /quote.*\d/i.test(aria)) {
          const m = aria.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
          if (m) quotes = Math.max(quotes, parseStatText(m[1]))
        }
      })
    }

    // Impressions/views
    let impressions = 0
    article.querySelectorAll('a[href*="/analytics"], span').forEach(el => {
      const aria = el.getAttribute('aria-label') || ''
      if (aria.toLowerCase().includes('view') || aria.toLowerCase().includes('impression')) {
        const m = aria.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
        if (m) impressions = parseStatText(m[1])
      }
    })
    // Fallback: look for analytics link text
    if (!impressions) {
      const analyticsLink = article.querySelector('a[href$="/analytics"]')
      if (analyticsLink) {
        const t = analyticsLink.textContent?.trim() || ''
        impressions = parseStatText(t)
      }
    }

    // ── media ────────────────────────────────────────────────────────────
    const media: TweetMedia[] = []

    // Images
    article.querySelectorAll('[data-testid="tweetPhoto"] img').forEach(img => {
      const src = (img as HTMLImageElement).src
      if (src && !src.includes('profile_images') && !src.includes('emoji')) {
        // Upgrade to orig quality
        const origUrl = src.replace(/&name=\w+/, '&name=orig').replace(/\?format=/, '?format=')
        media.push({ type: 'image', url: origUrl, tweetUrl: url, downloadable: true })
      }
    })

    // Videos / GIFs
    article.querySelectorAll('[data-testid="videoPlayer"] video, video').forEach(v => {
      const poster = (v as HTMLVideoElement).poster || ''
      media.push({ type: 'video', url: poster, tweetUrl: url, downloadable: false })
    })

    // ── quoted tweet ──────────────────────────────────────────────────────
    // Multiple detection strategies — X uses different DOM patterns in different contexts
    const hasQuotedContent = !!article.querySelector('[data-testid="quotedContent"]')
    const hasQuotedAriaLabel = !!article.querySelector('[aria-label*="Quote"]')
    // Two tweetText elements = outer tweet + embedded quoted tweet
    const tweetTextCount = article.querySelectorAll('[data-testid="tweetText"]').length
    const is_quote = hasQuotedContent || hasQuotedAriaLabel || tweetTextCount >= 2

    let quoted_tweet: QuotedTweetSnapshot | null = null

    if (is_quote) {
      const qContainer = article.querySelector('[data-testid="quotedContent"]') ||
        article.querySelector('div[role="link"][tabindex="0"]')

      if (qContainer) {
        quoted_tweet = parseQuotedTweetNode(qContainer, url)
      }
    }

    return {
      id,
      url,
      date,
      text,
      author_name,
      author_handle,
      is_retweet,
      is_reply,
      is_quote,
      is_pinned,
      likes,
      retweets,
      quotes,
      replies: replies_count,
      impressions,
      bookmarks,
      views: impressions,
      media,
      reply_to_handle,
      quoted_tweet,
    }
  } catch {
    return null
  }
}

/**
 * Parses the embedded quoted-tweet container into a QuotedTweetSnapshot.
 */
export function parseQuotedTweetNode(
  container: Element,
  parentUrl: string
): QuotedTweetSnapshot | null {
  try {
    // URL
    const linkEl = container.querySelector('a[href*="/status/"]') as HTMLAnchorElement | null
    const href = linkEl?.href || parentUrl
    const statusMatch = href.match(/\/status\/(\d+)/)
    const id = statusMatch ? statusMatch[1] : 'unknown'
    const url = statusMatch ? `https://x.com${new URL(href).pathname}` : parentUrl

    // Author
    const userNameEl = container.querySelector('[data-testid="User-Name"]')
    let author_name = ''
    let author_handle = ''
    if (userNameEl) {
      const spans = userNameEl.querySelectorAll('span')
      author_name = spans[0]?.textContent?.trim() || ''
      spans.forEach(s => {
        if (s.textContent?.startsWith('@')) author_handle = s.textContent.trim().replace('@', '')
      })
      if (!author_handle) {
        const aEl = userNameEl.querySelector('a[href^="/"]') as HTMLAnchorElement | null
        author_handle = aEl?.getAttribute('href')?.replace('/', '') || ''
      }
    }

    // Date
    const timeEl = container.querySelector('time')
    const date = timeEl?.getAttribute('datetime') || new Date().toISOString()

    // Text
    const textEl = container.querySelector('[data-testid="tweetText"]')
    const text = textEl?.textContent?.trim() || ''

    // Stats (quoted tweets often don't show stats, so default 0)
    const getQStat = (testId: string): number => {
      const btn = container.querySelector(`[data-testid="${testId}"]`)
      if (!btn) return 0
      const aria = btn.getAttribute('aria-label') || ''
      const m = aria.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
      return m ? parseStatText(m[1]) : 0
    }

    // Media
    const media: TweetMedia[] = []
    container.querySelectorAll('[data-testid="tweetPhoto"] img').forEach(img => {
      const src = (img as HTMLImageElement).src
      if (src && !src.includes('profile_images')) {
        media.push({ type: 'image', url: src, tweetUrl: url, downloadable: true })
      }
    })
    container.querySelectorAll('video').forEach(v => {
      media.push({ type: 'video', url: (v as HTMLVideoElement).poster || '', tweetUrl: url, downloadable: false })
    })

    return {
      id,
      url,
      date,
      text,
      author_name,
      author_handle,
      likes: getQStat('like'),
      retweets: getQStat('retweet'),
      quotes: 0,
      replies: getQStat('reply'),
      impressions: 0,
      media,
    }
  } catch {
    return null
  }
}

/**
 * Checks if a tweet passes the user's ExtractorConfig filters.
 */
export function passesTweetFilter(tweet: ExtractedTweet, config: ExtractorConfig): boolean {
  if (!config.includePinned && tweet.is_pinned) return false
  if (!config.includeRetweets && tweet.is_retweet) return false
  if (!config.includeReplies && tweet.is_reply) return false
  if (!config.includeQuotes && tweet.is_quote) return false
  if (!config.includeOriginal && !tweet.is_retweet && !tweet.is_reply && !tweet.is_quote) return false
  if (config.mediaOnly && tweet.media.length === 0) return false

  if (config.fromDate) {
    const from = new Date(config.fromDate).getTime()
    const tweetDate = new Date(tweet.date).getTime()
    if (tweetDate < from) return false
  }
  if (config.toDate) {
    const to = new Date(config.toDate).getTime() + 86400000 // inclusive day
    const tweetDate = new Date(tweet.date).getTime()
    if (tweetDate > to) return false
  }

  return true
}
