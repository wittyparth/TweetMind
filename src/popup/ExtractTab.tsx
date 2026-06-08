import { useState, useEffect, useRef, useCallback } from 'react'
import type { ExtractedTweet, ExtractorConfig, ProfileStats } from '../lib/extractor'
import { DEFAULT_EXTRACTOR_CONFIG } from '../lib/extractor'
import { toJSON, toCSV, downloadBlob, buildMediaDownloadQueue } from '../lib/export'
import { saveExtractJob } from '../lib/storage'

// ── Types ────────────────────────────────────────────────────────────────

type ExtractState = 'idle' | 'running' | 'paused' | 'done' | 'error'

// ── Icons ────────────────────────────────────────────────────────────────

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
)

const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="5 3 19 12 5 21 5 3"/>
  </svg>
)

const PauseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>
  </svg>
)

const StopIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <rect x="3" y="3" width="18" height="18" rx="2"/>
  </svg>
)

const ImageIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
    <polyline points="21 15 16 10 5 21"/>
  </svg>
)

const VideoIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>
  </svg>
)

const QuoteIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/>
    <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>
  </svg>
)

// ── Utility ──────────────────────────────────────────────────────────────

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}


function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return iso
  }
}

// ── Stat pill ────────────────────────────────────────────────────────────

function StatPill({ icon, value, color }: { icon: string; value: number; color: string }) {
  if (value === 0) return null
  return (
    <span className="ex-stat-pill" style={{ color }}>
      {icon} {formatNum(value)}
    </span>
  )
}

// ── Quoted tweet mini-card ────────────────────────────────────────────────

function QuotedCard({ qt }: { qt: NonNullable<ExtractedTweet['quoted_tweet']> }) {
  return (
    <div className="ex-quoted-card">
      <div className="ex-quoted-header">
        <QuoteIcon />
        <span className="ex-quoted-author">@{qt.author_handle}</span>
        {qt.author_name && <span className="ex-quoted-name">{qt.author_name}</span>}
        <span className="ex-quoted-date">{formatDate(qt.date)}</span>
      </div>
      <p className="ex-quoted-text">{qt.text}</p>
      {qt.media.length > 0 && (
        <div className="ex-quoted-media-row">
          {qt.media.map((m, i) => (
            <span key={i} className="ex-media-badge">
              {m.type === 'video' ? <VideoIcon /> : <ImageIcon />}
            </span>
          ))}
        </div>
      )}
      {(qt.likes > 0 || qt.retweets > 0 || qt.replies > 0) && (
        <div className="ex-stat-row" style={{ marginTop: 6 }}>
          <StatPill icon="♥" value={qt.likes} color="var(--x-red)" />
          <StatPill icon="↺" value={qt.retweets} color="var(--x-green)" />
          <StatPill icon="💬" value={qt.replies} color="var(--x-blue)" />
        </div>
      )}
      <a href={qt.url} target="_blank" rel="noreferrer" className="ex-quoted-link">
        Open tweet →
      </a>
    </div>
  )
}

// ── Tweet preview card ────────────────────────────────────────────────────

function TweetPreviewCard({ tweet }: { tweet: ExtractedTweet }) {
  const [expanded, setExpanded] = useState(false)

  const badges = [
    tweet.is_retweet && <span key="rt" className="ex-badge ex-badge-rt">RT</span>,
    tweet.is_reply && <span key="rp" className="ex-badge ex-badge-reply">Reply</span>,
    tweet.is_quote && <span key="qt" className="ex-badge ex-badge-quote">Quote</span>,
    tweet.is_pinned && <span key="pi" className="ex-badge ex-badge-pin">📌</span>,
  ].filter(Boolean)

  return (
    <div className={`ex-tweet-card${expanded ? ' expanded' : ''}`} onClick={() => setExpanded(e => !e)}>
      <div className="ex-tweet-header">
        <span className="ex-tweet-handle">@{tweet.author_handle}</span>
        {badges}
        <span className="ex-tweet-date">{formatDate(tweet.date)}</span>
      </div>

      <p className={`ex-tweet-text${expanded ? '' : ' clamped'}`}>{tweet.text || <em>No text</em>}</p>

      {/* Media badges */}
      {tweet.media.length > 0 && (
        <div className="ex-media-badges">
          {tweet.media.map((m, i) => (
            <span key={i} className="ex-media-badge">
              {m.type === 'video' ? <VideoIcon /> : <ImageIcon />}
              {m.type}
            </span>
          ))}
        </div>
      )}

      {/* Quoted tweet */}
      {expanded && tweet.quoted_tweet && (
        <QuotedCard qt={tweet.quoted_tweet} />
      )}

      {/* Stats */}
      <div className="ex-stat-row">
        <StatPill icon="♥" value={tweet.likes} color="var(--x-red)" />
        <StatPill icon="↺" value={tweet.retweets} color="var(--x-green)" />
        <StatPill icon="💬" value={tweet.replies} color="var(--x-blue)" />
        <StatPill icon="🔁" value={tweet.quotes} color="var(--x-purple)" />
        {tweet.impressions > 0 && <StatPill icon="👁" value={tweet.impressions} color="var(--x-muted)" />}
        {tweet.bookmarks > 0 && <StatPill icon="🔖" value={tweet.bookmarks} color="var(--x-yellow)" />}
      </div>
    </div>
  )
}

// ── Main ExtractTab component ────────────────────────────────────────────

export function ExtractTab() {
  const [config, setConfig] = useState<ExtractorConfig>(DEFAULT_EXTRACTOR_CONFIG)
  const [state, setState] = useState<ExtractState>('idle')
  const [tweets, setTweets] = useState<ExtractedTweet[]>([])
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [previewCount, setPreviewCount] = useState(5)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [downloadingMedia, setDownloadingMedia] = useState(false)
  const [mediaDownloadCount, setMediaDownloadCount] = useState(0)
  const savedRef = useRef(false)

  // ── Listen for progress from the content script (via background) ──────
  useEffect(() => {
    const handler = (msg: { type: string; payload?: { tweets?: ExtractedTweet[]; done?: boolean; state?: string; error?: string | null; profileStats?: ProfileStats | null } }) => {
      if (msg.type !== 'EXTRACT_PROGRESS') return
      const { tweets: batch, done, state: newState, error: err, profileStats: pStats } = msg.payload || {}
      if (batch) setTweets(batch)
      if (newState) setState(newState as ExtractState)
      if (err) setError(err)
      if (pStats) setProfileStats(pStats)
      
      if (done && !savedRef.current && batch && batch.length > 0) {
        savedRef.current = true
        saveExtractJob({
          username: config.username,
          tweetCount: batch.length,
          config: { limit: config.limit, fromDate: config.fromDate, toDate: config.toDate },
        })
      }
    }
    chrome.runtime.onMessage.addListener(handler)
    return () => chrome.runtime.onMessage.removeListener(handler)
  }, [config])

  // ── Controls ─────────────────────────────────────────────────────────

  const handleStart = useCallback(() => {
    if (!config.username.trim()) return
    savedRef.current = false
    setTweets([])
    setProfileStats(null)
    setError(null)
    setState('running')
    chrome.runtime.sendMessage({
      type: 'EXTRACT_START',
      payload: { ...config, username: config.username.replace('@', '') },
    })
  }, [config])

  const handlePause = () => {
    setState('paused')
    chrome.runtime.sendMessage({ type: 'EXTRACT_PAUSE' })
  }

  const handleResume = () => {
    setState('running')
    chrome.runtime.sendMessage({ type: 'EXTRACT_RESUME' })
  }

  const handleStop = () => {
    chrome.runtime.sendMessage({ type: 'EXTRACT_STOP' })
    setState('done')
  }

  const handleExportJSON = () => {
    const blob = toJSON(tweets, profileStats)
    const handle = config.username.replace('@', '') || 'tweets'
    downloadBlob(blob, `${handle}_tweets_${Date.now()}.json`)
  }

  const handleExportCSV = () => {
    const blob = toCSV(tweets, profileStats)
    const handle = config.username.replace('@', '') || 'tweets'
    downloadBlob(blob, `${handle}_tweets_${Date.now()}.csv`)
  }

  const handleDownloadMedia = async () => {
    setDownloadingMedia(true)
    const queue = buildMediaDownloadQueue(tweets, config.username.replace('@', ''))
    const downloadableItems = queue.filter(i => i.url)
    setMediaDownloadCount(downloadableItems.length)
    chrome.runtime.sendMessage({
      type: 'EXTRACT_DOWNLOAD_MEDIA',
      payload: { items: downloadableItems },
    }, () => setDownloadingMedia(false))
  }

  const cfg = (patch: Partial<ExtractorConfig>) => setConfig(c => ({ ...c, ...patch }))

  const isRunning = state === 'running'
  const isPaused = state === 'paused'
  const isDone = state === 'done'
  const isActive = isRunning || isPaused
  const hasResults = tweets.length > 0

  const progress = Math.min((tweets.length / Math.max(config.limit, 1)) * 100, 100)
  const mediaCount = tweets.reduce((acc, t) => acc + t.media.length + (t.quoted_tweet?.media.length ?? 0), 0)
  const quoteCount = tweets.filter(t => t.is_quote).length
  const imageCount = tweets.reduce((acc, t) => acc + t.media.filter(m => m.type === 'image').length, 0)
  const videoCount = tweets.reduce((acc, t) => acc + t.media.filter(m => m.type === 'video').length, 0)

  return (
    <div className="tab-content ex-tab">

      {/* ── Username input ── */}
      <div className="ex-section">
        <label className="field-label">X Username</label>
        <div className="ex-username-row">
          <span className="ex-at-prefix">@</span>
          <input
            className="x-input ex-username-input"
            type="text"
            placeholder="handle"
            value={config.username.replace('@', '')}
            onChange={e => cfg({ username: e.target.value.replace('@', '') })}
            disabled={isActive}
          />
        </div>
      </div>

      {/* ── Limit + Date range ── */}
      <div className="ex-row-2col">
        <div className="ex-section">
          <label className="field-label">
            Max Tweets {(!config.fromDate && !config.toDate) && <span style={{ color: 'var(--x-green)' }}> (All fallback if unmodified)</span>}
          </label>
          <input
            className="x-input"
            type="number"
            min={10}
            max={5000}
            step={10}
            value={config.limit}
            onChange={e => cfg({ limit: Math.max(10, Math.min(5000, Number(e.target.value))) })}
            disabled={isActive}
          />
        </div>
      </div>

      <div className="ex-row-2col">
        <div className="ex-section">
          <label className="field-label">From Date</label>
          <input
            className="x-input"
            type="date"
            value={config.fromDate || ''}
            onChange={e => cfg({ fromDate: e.target.value || null })}
            disabled={isActive}
          />
        </div>
        <div className="ex-section">
          <label className="field-label">To Date</label>
          <input
            className="x-input"
            type="date"
            value={config.toDate || ''}
            onChange={e => cfg({ toDate: e.target.value || null })}
            disabled={isActive}
          />
        </div>
      </div>

      {/* ── Tweet type filters ── */}
      <div className="ex-section">
        <label className="field-label">Include Tweet Types</label>
        <div className="ex-checkbox-grid">
          {[
            { key: 'includeOriginal', label: 'Original' },
            { key: 'includeReplies', label: 'Replies' },
            { key: 'includeRetweets', label: 'Reposts' },
            { key: 'includeQuotes', label: 'Quotes' },
          ].map(({ key, label }) => (
            <label key={key} className="ex-checkbox-label">
              <input
                type="checkbox"
                className="ex-checkbox"
                checked={config[key as keyof ExtractorConfig] as boolean}
                onChange={e => cfg({ [key]: e.target.checked })}
                disabled={isActive}
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      {/* ── Toggles ── */}
      <div className="ex-toggle-row">
        <label className="ex-toggle-label">
          <span>Include pinned tweet</span>
          <label className="x-toggle">
            <input type="checkbox" checked={config.includePinned} onChange={e => cfg({ includePinned: e.target.checked })} disabled={isActive} />
            <span className="x-toggle-slider" />
          </label>
        </label>
        <label className="ex-toggle-label">
          <span>Media only</span>
          <label className="x-toggle">
            <input type="checkbox" checked={config.mediaOnly} onChange={e => cfg({ mediaOnly: e.target.checked })} disabled={isActive} />
            <span className="x-toggle-slider" />
          </label>
        </label>
      </div>

      {/* ── Advanced ── */}
      <button className="ex-advanced-toggle" onClick={() => setShowAdvanced(v => !v)}>
        {showAdvanced ? '▴' : '▾'} Advanced settings
      </button>
      {showAdvanced && (
        <div className="ex-section ex-advanced-panel">
          <label className="field-label">Scroll Delay: {config.scrollDelayMs}ms</label>
          <input
            type="range"
            min={500}
            max={3000}
            step={100}
            value={config.scrollDelayMs}
            onChange={e => cfg({ scrollDelayMs: Number(e.target.value) })}
            className="ex-range"
            disabled={isActive}
          />
          <div className="ex-range-labels">
            <span>Fast (risky)</span>
            <span>Slow (safe)</span>
          </div>
        </div>
      )}

      {/* ── Action buttons ── */}
      <div className="ex-actions">
        {!isActive ? (
          <button
            className="btn-primary"
            style={{ flex: 1 }}
            onClick={handleStart}
            disabled={!config.username.trim()}
          >
            <PlayIcon /> {isDone ? 'Extract Again' : 'Start Extracting'}
          </button>
        ) : (
          <>
            <button className="btn-ghost" onClick={isPaused ? handleResume : handlePause} style={{ flex: 1 }}>
              {isPaused ? <><PlayIcon /> Resume</> : <><PauseIcon /> Pause</>}
            </button>
            <button className="btn-ghost" onClick={handleStop} style={{ color: 'var(--x-red)', borderColor: 'var(--x-red)' }}>
              <StopIcon /> Stop
            </button>
          </>
        )}
      </div>

      {/* ── Progress ── */}
      {(isActive || isDone) && (
        <div className="ex-progress-wrap">
          <div className="ex-progress-bar-track">
            <div
              className={`ex-progress-bar-fill${isRunning ? ' animated' : ''}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="ex-progress-stats">
            <span className={`ex-state-dot ex-state-${state}`} />
            <span className="ex-progress-label">
              {state === 'running' ? 'Extracting…' : state === 'paused' ? 'Paused' : 'Complete'}
            </span>
            <span style={{ marginLeft: 'auto', color: 'var(--x-text)', fontWeight: 700 }}>
              {tweets.length} tweet{tweets.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Summary chips */}
          {hasResults && (
            <div className="ex-summary-chips">
              {quoteCount > 0 && <span className="ex-chip ex-chip-quote">🔁 {quoteCount} quotes</span>}
              {imageCount > 0 && <span className="ex-chip ex-chip-image"><ImageIcon /> {imageCount} images</span>}
              {videoCount > 0 && <span className="ex-chip ex-chip-video"><VideoIcon /> {videoCount} videos</span>}
            </div>
          )}
        </div>
      )}

      {/* ── Error ── */}
      {error && (
        <div className="ex-error">⚠ {error}</div>
      )}

      {/* ── Export ── */}
      {hasResults && (
        <div className="ex-export-row">
          <button className="btn-ghost ex-export-btn" onClick={handleExportJSON}>
            <DownloadIcon /> JSON
          </button>
          <button className="btn-ghost ex-export-btn" onClick={handleExportCSV}>
            <DownloadIcon /> CSV
          </button>
          {mediaCount > 0 && (
            <button
              className="btn-ghost ex-export-btn"
              onClick={handleDownloadMedia}
              disabled={downloadingMedia}
              title={`Download ${mediaCount} media file${mediaCount !== 1 ? 's' : ''} (images only)`}
            >
              <DownloadIcon /> {downloadingMedia ? `${mediaDownloadCount} files…` : `Media (${mediaCount})`}
            </button>
          )}
        </div>
      )}

      {/* ── Tweet preview ── */}
      {hasResults && (
        <div className="ex-preview">
          <div className="ex-preview-header">
            <span className="section-title" style={{ marginBottom: 0 }}>Preview</span>
            <span style={{ color: 'var(--x-muted)', fontSize: 12 }}>Click a tweet to expand</span>
          </div>
          {tweets.slice(0, previewCount).map(t => (
            <TweetPreviewCard key={t.id} tweet={t} />
          ))}
          {tweets.length > previewCount && (
            <button className="btn-ghost" style={{ width: '100%', marginTop: 8 }} onClick={() => setPreviewCount(c => c + 10)}>
              Show more ({tweets.length - previewCount} remaining)
            </button>
          )}
        </div>
      )}

      {/* ── Empty state ── */}
      {state === 'idle' && !hasResults && (
        <div className="empty-state" style={{ marginTop: 20 }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
          <p>Enter a username and click<br/><strong>Start Extracting</strong> to begin.</p>
        </div>
      )}
    </div>
  )
}
