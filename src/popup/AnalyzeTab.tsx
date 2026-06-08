import { useState, useEffect } from 'react'
import type { ExtractedTweet } from '../lib/extractor'
import { getSettings, saveSettings, getVoiceProfile, saveVoiceProfile, saveTopTweetSamples } from '../lib/storage'
import type { VoiceProfile } from '../lib/storage'
import {
  analyzeProfileWithBackend,
  isBackendConfigured,
  toUserFriendlyApiError,
} from '../lib/api'
import { formatAnalysisAsMarkdown } from '../lib/format'

type AnalyzeState = 'idle' | 'extracting' | 'paused' | 'analyzing' | 'done' | 'error'

const SparkleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
    <path d="M11.66 2.37A2.02 2.02 0 0 1 12.34 2.37L14.49 6.74C14.71 7.18 15.11 7.55 15.58 7.73L20.2 9.53C21.05 9.87 21.05 10.99 20.2 11.33L15.58 13.13C15.11 13.31 14.71 13.68 14.49 14.12L12.34 18.49A2.02 2.02 0 0 1 11.66 18.49L9.51 14.12C9.29 13.68 8.89 13.31 8.42 13.13L3.8 11.33A1.06 1.06 0 0 1 3.8 9.53L8.42 7.73C8.89 7.55 9.29 7.18 9.51 6.74L11.66 2.37Z" />
  </svg>
)

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)

const MIN_ANALYSIS_TWEETS = 15
const MAX_ANALYSIS_TWEETS = 200
const EXTRACTION_LIMIT = 200

// Weighted engagement scoring — research-backed weights
// Retweets = reach amplification, Quotes = worthy of commentary,
// Replies = engagement, Likes = cheap passive signal
const SCORE_WEIGHTS = {
  retweet: 6,
  quote:   5,
  reply:   3,
  like:    1,
  impressionMult: 0.001,
  pinnedBonus: 10_000,
}

function computeTweetScore(t: ExtractedTweet): number {
  const base =
    t.retweets    * SCORE_WEIGHTS.retweet +
    t.quotes      * SCORE_WEIGHTS.quote   +
    t.replies     * SCORE_WEIGHTS.reply   +
    t.likes       * SCORE_WEIGHTS.like

  // If ALL stats are zero — DOM likely failed to extract; give a small penalty
  const hasStats = t.likes + t.retweets + t.replies + t.quotes > 0
  const noStatsPenalty = hasStats ? 0 : -5

  const impressionBoost = t.impressions > 0 ? t.impressions * SCORE_WEIGHTS.impressionMult : 0
  const pinnedBoost     = t.is_pinned ? SCORE_WEIGHTS.pinnedBonus : 0

  return base + noStatsPenalty + impressionBoost + pinnedBoost
}

type QualityTier = 'high' | 'medium' | 'low'

function selectTweetsForAnalysis(
  sorted: ExtractedTweet[],
  requestedCount: number
): { tweets: ExtractedTweet[]; qualityTier: QualityTier } {
  const MIN_SCORE = 5 // at least 1 retweet or 5 likes equivalent

  const highQuality = sorted.filter((t) => computeTweetScore(t) >= MIN_SCORE)

  if (highQuality.length >= Math.min(requestedCount, 20)) {
    return { tweets: highQuality.slice(0, requestedCount), qualityTier: 'high' }
  }

  if (highQuality.length >= 10) {
    const medium = sorted.filter(
      (t) => computeTweetScore(t) > 0 && !highQuality.includes(t)
    )
    return {
      tweets: [...highQuality, ...medium].slice(0, requestedCount),
      qualityTier: 'medium',
    }
  }

  // Low quality: use recency (most recent = most authentic current voice)
  const byDate = [...sorted].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  )
  return { tweets: byDate.slice(0, requestedCount), qualityTier: 'low' }
}

function clampAnalysisCount(value: number): number {
  return Math.max(MIN_ANALYSIS_TWEETS, Math.min(MAX_ANALYSIS_TWEETS, value))
}


export function AnalyzeTab() {
  const [username, setUsername] = useState('')
  const [analysisTweetCount, setAnalysisTweetCount] = useState(50)
  const [state, setState] = useState<AnalyzeState>('idle')
  const [tweets, setTweets] = useState<ExtractedTweet[]>([])
  const [error, setError] = useState<string | null>(null)
  const [analysisRaw, setAnalysisRaw] = useState<string | null>(null)
  const [topTweets, setTopTweets] = useState<ExtractedTweet[]>([])
  const [_qualityTier, setQualityTier] = useState<QualityTier>('high')

  useEffect(() => {
    getSettings().then((settings) => {
      if (settings.xUsername && !username.trim()) {
        setUsername(settings.xUsername.replace('@', ''))
      }
      setAnalysisTweetCount(clampAnalysisCount(settings.analysisTweetCount || 50))
    })
  }, [])

  // Listen for INIT_ANALYSIS and EXTRACT_PROGRESS
  useEffect(() => {
    const handler = (msg: any) => {
      if (msg.type === 'INIT_ANALYSIS') {
        const nextUsername = msg.payload?.username || ''
        setUsername(nextUsername)
        if (msg.payload?.analysisTweetCount) {
          setAnalysisTweetCount(clampAnalysisCount(Number(msg.payload.analysisTweetCount)))
        }
      }
      
      if (msg.type === 'EXTRACT_PROGRESS') {
        const { tweets: batch, done, error: err, state: newState } = msg.payload || {}
        if (batch) setTweets(batch)
        if (err) {
          setError(err)
          setState('error')
        }
        
        if (newState === 'paused') setState('paused')
        if (newState === 'running') setState('extracting')
        
        if (done && !err && batch) {
          // Extraction phase complete, immediately trigger analysis phase
          processAndAnalyze(batch)
        }
      }
    }
    chrome.runtime.onMessage.addListener(handler)
    return () => chrome.runtime.onMessage.removeListener(handler)
  }, [])

  async function processAndAnalyze(allTweets: ExtractedTweet[]) {
    setState('analyzing')

    // Weighted engagement scoring — filter out retweets (they aren't the user's voice)
    const originalTweets = allTweets.filter((t) => !t.is_retweet)

    const sorted = [...originalTweets].sort(
      (a, b) => computeTweetScore(b) - computeTweetScore(a)
    )

    // Separate replies — include top 5 for conversational voice, rest as originals
    const topReplies   = sorted.filter((t) => t.is_reply).slice(0, 5)
    const topOriginals = sorted.filter((t) => !t.is_reply)

    // Quality gate + adaptive selection
    const tweetLimit = clampAnalysisCount(analysisTweetCount)
    const { tweets: selectedOriginals, qualityTier: tier } = selectTweetsForAnalysis(
      topOriginals,
      Math.max(tweetLimit - topReplies.length, 10)
    )
    const selectedTweets = [...selectedOriginals, ...topReplies]

    setQualityTier(tier)
    setTopTweets(selectedTweets)

    // Save top non-reply tweets as few-shot examples for generation
    await saveTopTweetSamples(
      selectedOriginals.slice(0, 10).map((t) => ({
        text: t.text,
        score: computeTweetScore(t),
        date: t.date,
      }))
    )

    // Debug logging
    console.log(
      `%c[TweetMind] ✨ Sending ${selectedTweets.length} tweets to LLM (quality: ${tier})`,
      'color: #7856ff; font-weight: bold; font-size: 14px;'
    )
    selectedTweets.forEach((t, i) => {
      const score = computeTweetScore(t)
      console.log(
        `[${i + 1}] Score: ${Math.round(score)} (L:${t.likes} RT:${t.retweets} Q:${t.quotes}) | ${t.text.slice(0, 60)}...`
      )
    })

    const qualityNote =
      tier === 'low'
        ? 'NOTE: Low engagement data — focus on writing patterns and style, not viral signals.'
        : tier === 'medium'
          ? 'Note: Mixed quality data — some tweets may have low engagement.'
          : undefined

    try {
      const profileNow = await getVoiceProfile()
      const settings = await getSettings()

      let nextProfile: VoiceProfile
      let sourceCount = selectedTweets.length
      let source: 'backend' | 'local-fallback' = 'backend'

      if (!isBackendConfigured()) {
        throw new Error('Backend URL is required for profile analysis history persistence.')
      }

      const backendProfile = await analyzeProfileWithBackend({
        name: profileNow?.name || selectedTweets[0]?.author_name || `@${username}`,
        bio: profileNow?.bio || '',
        pinned_tweet: profileNow?.pinned_tweet || '',
        tweets: selectedTweets.map((tweet) => ({ id: tweet.id, text: tweet.text })),
        analysis_tweet_count: selectedTweets.length,
        custom_prompt: qualityNote,
        provider: settings.provider,
        model: settings.model,
      })

      nextProfile = backendProfile.profile
      sourceCount = backendProfile.source_tweet_count || selectedTweets.length
      source = 'backend'

      await saveVoiceProfile(nextProfile)
      setAnalysisRaw(formatAnalysisAsMarkdown(nextProfile, sourceCount, source))
      setState('done')
    } catch (err: any) {
      setError(toUserFriendlyApiError(err))
      setState('error')
    }
  }

  async function handleStart() {
    if (!username.trim()) return

    const normalizedCount = clampAnalysisCount(analysisTweetCount)
    await saveSettings({
      xUsername: username.replace('@', ''),
      analysisTweetCount: normalizedCount,
      pendingInitialAnalysis: false,
    })

    setTweets([])
    setError(null)
    setAnalysisRaw(null)
    setTopTweets([])
    setState('extracting')
    
    // Fire off extract with strict rules for analysis
    chrome.runtime.sendMessage({
      type: 'EXTRACT_START',
      payload: {
        username: username.replace('@', ''),
        limit: EXTRACTION_LIMIT,
        fromDate: null,
        toDate: null,
        includeOriginal: true,
        includeReplies: true,  // enabled — replies reveal authentic conversational voice
        includeRetweets: false,
        includeQuotes: true,
        includePinned: true,
        mediaOnly: false,
        scrollDelayMs: 1500,
      },
    })
  }

  function handleStop() {
    chrome.runtime.sendMessage({ type: 'EXTRACT_STOP' })
    setState('idle')
    setError('Analysis manually cancelled.')
  }

  function handlePause() {
    setState('paused')
    chrome.runtime.sendMessage({ type: 'EXTRACT_PAUSE' })
  }

  function handleResume() {
    setState('extracting')
    chrome.runtime.sendMessage({ type: 'EXTRACT_RESUME' })
  }

  const progress = Math.min((tweets.length / EXTRACTION_LIMIT) * 100, 100)

  return (
    <div className="tab-content ex-tab">
      <div className="ex-section">
        <label className="field-label">X Username to Analyze</label>
        <div className="ex-username-row">
          <span className="ex-at-prefix">@</span>
          <input
            className="x-input ex-username-input"
            type="text"
            placeholder="handle"
            value={username.replace('@', '')}
            onChange={e => setUsername(e.target.value.replace('@', ''))}
            disabled={state === 'extracting' || state === 'analyzing' || state === 'paused'}
          />
        </div>
      </div>

      <div className="ex-section">
        <label className="field-label">Tweets sent to AI after filtering</label>
        <input
          className="x-input"
          type="number"
          min={MIN_ANALYSIS_TWEETS}
          max={MAX_ANALYSIS_TWEETS}
          step={5}
          value={analysisTweetCount}
          onChange={(e) => setAnalysisTweetCount(clampAnalysisCount(Number(e.target.value) || 50))}
          disabled={state === 'extracting' || state === 'analyzing' || state === 'paused'}
        />
      </div>

      <div className="ex-actions" style={{ display: 'flex', gap: '8px' }}>
        {state === 'idle' || state === 'done' || state === 'error' ? (
          <button
            className="btn-primary"
            style={{ flex: 1, backgroundColor: 'var(--x-purple)' }}
            onClick={handleStart}
            disabled={!username.trim()}
          >
            <SparkleIcon /> {state === 'done' ? 'Run Another Analysis' : 'Start Deep Analysis'}
          </button>
        ) : (
          <>
            {state === 'paused' ? (
              <button className="btn-primary" style={{ flex: 1, backgroundColor: 'var(--x-green)' }} onClick={handleResume}>
                ▶ Resume
              </button>
            ) : (
              <button 
                className="btn-ghost" 
                style={{ flex: 1 }} 
                onClick={state === 'extracting' ? handlePause : undefined}
                disabled={state === 'analyzing'}
              >
                {state === 'extracting' && <span style={{ marginRight: 6 }}>⏸</span>}
                {state === 'analyzing' && <span className="ex-spinner" style={{ width: 14, height: 14 }} />}
                {state === 'extracting' ? 'Pause Extraction' : `Analyzing Top ${clampAnalysisCount(analysisTweetCount)}...`}
              </button>
            )}
            
            <button
              className="btn-danger"
              style={{ padding: '0 16px', fontWeight: 600, fontSize: 13 }}
              onClick={handleStop}
              disabled={state === 'analyzing'}
            >
              Stop
            </button>
          </>
        )}
      </div>

      {(state === 'extracting' || state === 'analyzing' || state === 'paused') && !analysisRaw && (
        <div className="ex-progress-wrap" style={{ marginTop: 20 }}>
          <div className="ex-progress-bar-track">
            <div
              className={`ex-progress-bar-fill ${state === 'paused' ? '' : 'animated'}`}
              style={{ width: `${state === 'analyzing' ? 100 : progress}%`, backgroundColor: state === 'paused' ? 'var(--x-muted)' : 'var(--x-purple)' }}
            />
          </div>
          <div className="ex-progress-stats">
            <span className="ex-state-dot" style={{ backgroundColor: state === 'paused' ? 'var(--x-muted)' : 'var(--x-purple)' }} />
            <span className="ex-progress-label">
              {state === 'paused' ? `Paused at ${tweets.length} / ${EXTRACTION_LIMIT}` : state === 'extracting' ? `Collected ${tweets.length} / ${EXTRACTION_LIMIT}` : 'AI is processing patterns...'}
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="ex-error" style={{ marginTop: 20 }}>⚠ {error}</div>
      )}

      {state === 'done' && analysisRaw && (
        <div className="ex-section" style={{ marginTop: 20 }}>
          {/* Top 3 Preview */}
          {topTweets.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <div className="ex-preview-header">
                <span className="section-title">Highest Performing</span>
                <span style={{ color: 'var(--x-muted)', fontSize: 12 }}>Top 3 of {tweets.length}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                {topTweets.slice(0, 3).map((t, idx) => (
                  <div key={idx} className="ex-tweet-card" style={{ padding: '12px' }}>
                    <div className="ex-tweet-header" style={{ marginBottom: '6px' }}>
                      <span className="ex-tweet-handle">@{t.author_handle}</span>
                      <span className="ex-tweet-date" style={{ marginLeft: 'auto' }}>{new Date(t.date).toLocaleDateString()}</span>
                    </div>
                    <p className="ex-tweet-text clamped" style={{ fontSize: '13px', margin: '0 0 10px 0' }}>{t.text}</p>
                    <div style={{ display: 'flex', gap: '12px', fontSize: '12px', color: 'var(--x-muted)' }}>
                      <span>♥ {t.likes}</span>
                      <span>↺ {t.retweets}</span>
                      <span>💬 {t.replies}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="ex-preview-header">
            <span className="section-title">Deep Analysis Results</span>
            <span style={{ color: 'var(--x-muted)', fontSize: 12 }}>Based on top {topTweets.length} after filtering</span>
          </div>
          <div className="ex-tweet-card" style={{ padding: '16px', background: 'rgba(120,86,255,0.05)', borderColor: 'rgba(120,86,255,0.2)' }}>
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 13, color: 'var(--x-text)' }}>
              {analysisRaw}
            </div>
          </div>
          <div className="ex-export-row" style={{ marginTop: 12 }}>
            <button 
              className="btn-ghost ex-export-btn" 
              onClick={() => {
                const blob = new Blob([analysisRaw], { type: 'text/markdown' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `${username || 'user'}_analysis.md`
                a.click()
                URL.revokeObjectURL(url)
              }}
            >
              <DownloadIcon /> Download as Markdown
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
