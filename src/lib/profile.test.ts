import { describe, expect, it } from 'vitest'

import {
  createEmptyVoiceProfile,
  extractProfileFromTweets,
  mergeProfileRecords,
  scoreTweet,
  selectTopTweets,
  shouldRefreshProfile,
  type ProfileRecord,
  type TweetSignal,
} from './profile'

describe('profile scoring and refresh', () => {
  it('scores tweet with weighted interactions and recency boost', () => {
    const now = new Date('2026-03-28T00:00:00Z')
    const signal: TweetSignal = {
      text: 'Shipped the feature today',
      likes: 10,
      reposts: 3,
      replies: 2,
      bookmarks: 1,
      createdAt: '2026-03-20T00:00:00Z',
    }

    const score = scoreTweet(signal, now)
    expect(score).toBeCloseTo((10 * 3 + 3 * 5 + 2 * 4 + 1 * 2) * 1.3)
  })

  it('selects top tweets by score', () => {
    const now = new Date('2026-03-28T00:00:00Z')
    const input: TweetSignal[] = Array.from({ length: 20 }).map((_, index) => ({
      text: `tweet-${index}`,
      likes: index,
      reposts: index,
      replies: index,
      bookmarks: index,
      createdAt: '2026-01-01T00:00:00Z',
    }))

    const top = selectTopTweets(input, 15, now)
    expect(top).toHaveLength(15)
    expect(top[0]?.text).toBe('tweet-19')
  })

  it('detects refresh interval beyond 30 days', () => {
    const shouldRefresh = shouldRefreshProfile('2026-02-01T00:00:00Z', new Date('2026-03-28T00:00:00Z'))
    expect(shouldRefresh).toBe(true)
  })

  it('merges profile records by latest updatedAt', () => {
    const local: ProfileRecord = {
      profile: { ...createEmptyVoiceProfile(), current_build: 'local-build' },
      updatedAt: '2026-03-27T10:00:00Z',
      version: 2,
    }

    const remote: ProfileRecord = {
      profile: { ...createEmptyVoiceProfile(), current_build: 'remote-build' },
      updatedAt: '2026-03-28T10:00:00Z',
      version: 3,
    }

    const merged = mergeProfileRecords(local, remote)
    expect(merged.profile.current_build).toBe('remote-build')
    expect(merged.version).toBe(3)
  })

  it('extracts profile signature phrases from top tweets', () => {
    const now = new Date('2026-03-28T00:00:00Z')
    const tweets: TweetSignal[] = [
      {
        text: 'straight facts, shipped today',
        likes: 100,
        reposts: 10,
        replies: 5,
        bookmarks: 2,
        createdAt: '2026-03-21T00:00:00Z',
      },
      {
        text: 'bro what this bug was wild',
        likes: 90,
        reposts: 9,
        replies: 4,
        bookmarks: 1,
        createdAt: '2026-03-19T00:00:00Z',
      },
    ]

    const profile = extractProfileFromTweets(tweets, now)
    expect(profile.signaturePhrases.length).toBeGreaterThan(0)
  })
})
