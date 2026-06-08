// ── Export helpers ──────────────────────────────────────────────────────────
import type { ExtractedTweet, TweetMedia, ProfileStats } from './extractor'

// ── JSON ──────────────────────────────────────────────────────────────────

export function toJSON(tweets: ExtractedTweet[], profileStats?: ProfileStats | null): Blob {
  const data = profileStats ? { profile: profileStats, tweets } : tweets
  const json = JSON.stringify(data, null, 2)
  return new Blob([json], { type: 'application/json' })
}

// ── CSV ───────────────────────────────────────────────────────────────────

const CSV_COLS = [
  'id', 'url', 'date', 'text', 'author_name', 'author_handle',
  'is_retweet', 'is_reply', 'is_quote', 'is_pinned',
  'likes', 'retweets', 'quotes', 'replies', 'impressions', 'bookmarks', 'views',
  'reply_to_handle',
  'media_urls',
  // Quoted tweet columns (flattened, prefixed)
  'quoted_id', 'quoted_url', 'quoted_date', 'quoted_text',
  'quoted_author_name', 'quoted_author_handle',
  'quoted_likes', 'quoted_retweets', 'quoted_replies', 'quoted_impressions',
  'quoted_media_urls',
  // Profile stats
  'profile_name', 'profile_bio', 'profile_followers', 'profile_following'
] as const

function escapeCSV(val: unknown): string {
  if (val === null || val === undefined) return ''
  const s = String(val)
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function mediaUrls(media: TweetMedia[]): string {
  return media.map(m => m.url).join(' | ')
}

export function toCSV(tweets: ExtractedTweet[], profileStats?: ProfileStats | null): Blob {
  const rows: string[] = [CSV_COLS.join(',')]

  for (const t of tweets) {
    const q = t.quoted_tweet
    const row = [
      t.id,
      t.url,
      t.date,
      t.text,
      t.author_name,
      t.author_handle,
      t.is_retweet,
      t.is_reply,
      t.is_quote,
      t.is_pinned,
      t.likes,
      t.retweets,
      t.quotes,
      t.replies,
      t.impressions,
      t.bookmarks,
      t.views,
      t.reply_to_handle ?? '',
      mediaUrls(t.media),
      // Quoted tweet
      q?.id ?? '',
      q?.url ?? '',
      q?.date ?? '',
      q?.text ?? '',
      q?.author_name ?? '',
      q?.author_handle ?? '',
      q?.likes ?? '',
      q?.retweets ?? '',
      q?.replies ?? '',
      q?.impressions ?? '',
      q ? mediaUrls(q.media) : '',
      // Profile
      profileStats?.name ?? '',
      profileStats?.bio ?? '',
      profileStats?.followers ?? '',
      profileStats?.following ?? '',
    ].map(escapeCSV)

    rows.push(row.join(','))
  }

  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
}

// ── File download trigger ─────────────────────────────────────────────────

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href    = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, 500)
}

// ── Media download (via background service worker) ─────────────────────────

export interface MediaDownloadRequest {
  url: string
  filename: string
}

export function buildMediaDownloadQueue(
  tweets: ExtractedTweet[],
  username: string
): MediaDownloadRequest[] {
  const queue: MediaDownloadRequest[] = []
  const folder = `TweetMind/${username}`

  for (const tweet of tweets) {
    const allMedia = [
      ...tweet.media,
      ...(tweet.quoted_tweet?.media ?? []),
    ]
    allMedia.forEach((m, idx) => {
      if (!m.downloadable || !m.url) return
      const ext = m.type === 'gif' ? 'gif' : 'jpg'
      const filename = `${folder}/${tweet.id}_media_${idx + 1}.${ext}`
      queue.push({ url: m.url, filename })
    })
  }

  return queue
}
