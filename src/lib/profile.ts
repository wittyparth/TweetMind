export type TweetSignal = {
  text: string
  likes: number
  reposts: number
  replies: number
  bookmarks: number
  createdAt: string
}

export type VoiceProfile = {
  topics: string[]
  signaturePhrases: string[]
  current_build: string
  current_learning: string
  goal: string
}

export type ProfileRecord = {
  profile: VoiceProfile
  updatedAt: string
  version: number
}

const COMMON_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'was',
  'are',
  'you',
  'your',
  'have',
  'has',
  'just',
  'today',
])

export function createEmptyVoiceProfile(): VoiceProfile {
  return {
    topics: [],
    signaturePhrases: [],
    current_build: '',
    current_learning: '',
    goal: '',
  }
}

export function scoreTweet(signal: TweetSignal, now = new Date()): number {
  const base = signal.likes * 3 + signal.reposts * 5 + signal.replies * 4 + signal.bookmarks * 2

  const createdAt = new Date(signal.createdAt).getTime()
  const windowStart = now.getTime() - 30 * 24 * 60 * 60 * 1000
  if (createdAt >= windowStart) {
    return base * 1.3
  }

  return base
}

export function selectTopTweets(signals: TweetSignal[], limit = 15, now = new Date()): TweetSignal[] {
  return [...signals].sort((a, b) => scoreTweet(b, now) - scoreTweet(a, now)).slice(0, limit)
}

export function extractProfileFromTweets(signals: TweetSignal[], now = new Date()): VoiceProfile {
  const topSignals = selectTopTweets(signals, 15, now)
  const tokens = topSignals
    .flatMap((signal) => signal.text.toLowerCase().split(/\W+/))
    .filter((word) => word.length > 3 && !COMMON_WORDS.has(word))

  const counts = new Map<string, number>()
  tokens.forEach((token) => {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  })

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([word]) => word)

  return {
    ...createEmptyVoiceProfile(),
    topics: ranked.slice(0, 5),
    signaturePhrases: ranked.slice(0, 6),
  }
}

export function shouldRefreshProfile(lastUpdatedAt: string | null, now = new Date(), refreshDays = 30): boolean {
  if (!lastUpdatedAt) {
    return true
  }

  const last = new Date(lastUpdatedAt).getTime()
  const maxAge = refreshDays * 24 * 60 * 60 * 1000
  return now.getTime() - last >= maxAge
}

export function mergeProfileRecords(local: ProfileRecord | null, remote: ProfileRecord | null): ProfileRecord {
  if (!local && !remote) {
    return {
      profile: createEmptyVoiceProfile(),
      updatedAt: new Date(0).toISOString(),
      version: 0,
    }
  }

  if (!local) {
    return remote as ProfileRecord
  }

  if (!remote) {
    return local
  }

  return new Date(remote.updatedAt).getTime() >= new Date(local.updatedAt).getTime() ? remote : local
}
