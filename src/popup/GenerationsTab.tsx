import { useState, useEffect } from 'react'
import { getSettings } from '../lib/storage'
import {
  clearHistoryInBackend,
  getHistoryFromBackend,
  getUsageTodayWithBackend,
  isBackendConfigured,
  type HistoryItem,
} from '../lib/api'
import { formatAnalysisAsMarkdown } from '../lib/format'
import { downloadBlob } from '../lib/export'

type FilterType = 'all' | 'tweet' | 'reply' | 'quote' | 'analysis'

const FILTERS: { value: FilterType; label: string; emoji: string }[] = [
  { value: 'all',      label: 'All',      emoji: '✦' },
  { value: 'tweet',    label: 'Tweets',   emoji: '🐦' },
  { value: 'reply',    label: 'Replies',  emoji: '💬' },
  { value: 'quote',    label: 'Quotes',   emoji: '🔁' },
  { value: 'analysis', label: 'Analysis', emoji: '🧠' },
]

function timeAgo(ts: number): string {
  if (!Number.isFinite(ts)) return 'just now'
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1)  return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

// ── Toggleable Generation Item ─────────────────────────────────────────────────

interface GenItemProps {
  gen: HistoryItem
}

function GenItem({ gen }: GenItemProps) {
  const [expanded, setExpanded] = useState(false)
  // For non-analysis items: track which variants are expanded
  const [expandedVariants, setExpandedVariants] = useState<Set<number>>(new Set([0]))

  const toggleVariant = (idx: number) => {
    setExpandedVariants((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) {
        next.delete(idx)
      } else {
        next.add(idx)
      }
      return next
    })
  }

  const typeEmoji =
    gen.type === 'tweet'    ? '🐦 Tweet'
    : gen.type === 'reply'  ? '💬 Reply'
    : gen.type === 'quote'  ? '🔁 Quote'
    :                         '🧠 Analysis'

  // Preview text — first 100 chars of first variant
  const previewText = gen.variants[0]?.text?.slice(0, 100) ?? ''

  return (
    <div className={`gen-item${expanded ? ' expanded' : ''}`} style={{ cursor: 'pointer' }}>
      {/* Collapsed header — always visible, clicking toggles */}
      <div
        className="gen-meta"
        onClick={() => setExpanded((v) => !v)}
        style={{ userSelect: 'none' }}
      >
        <span className={`gen-type-badge gen-type-${gen.type}`}>{typeEmoji}</span>
        {gen.tone && (
          <span style={{ fontSize: 11, color: 'var(--x-muted)' }}>{gen.tone}</span>
        )}
        <span className="gen-time">{timeAgo(Date.parse(gen.created_at))}</span>
        <span
          style={{
            marginLeft: 'auto',
            color: 'var(--x-muted)',
            fontSize: 12,
            transition: 'transform 0.2s',
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            display: 'inline-block',
          }}
        >
          ▾
        </span>
      </div>

      {/* Preview line (collapsed) */}
      {!expanded && previewText && (
        <p
          style={{
            fontSize: 12,
            color: 'var(--x-muted)',
            margin: '4px 0 0',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          onClick={() => setExpanded(true)}
        >
          {previewText}{previewText.length >= 100 ? '…' : ''}
        </p>
      )}

      {/* Expanded content */}
      {expanded && (
        <div style={{ marginTop: 10 }}>
          {gen.type === 'analysis' ? (
            // Analysis: show all variant text as-is (full content)
            <div
              style={{
                background: 'rgba(120,86,255,0.05)',
                border: '1px solid rgba(120,86,255,0.15)',
                borderRadius: 8,
                padding: '12px 14px',
              }}
            >
              {gen.profile ? (
                <>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65, fontSize: 13, color: 'var(--x-text)' }}>
                    {formatAnalysisAsMarkdown(gen.profile, gen.source_tweet_count || 0, 'backend')}
                  </div>
                  <div style={{ display: 'flex', gap: 10, marginTop: 12, borderTop: '1px solid rgba(120,86,255,0.2)', paddingTop: 12 }}>
                    <button
                      className="btn-ghost"
                      style={{ fontSize: 12, flex: 1 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        const md = formatAnalysisAsMarkdown(gen.profile!, gen.source_tweet_count || 0, 'backend')
                        downloadBlob(new Blob([md], { type: 'text/markdown' }), `${gen.profile?.name || 'persona'}_profile.md`)
                      }}
                    >
                      ⬇️ Download Markdown
                    </button>
                    <button
                      className="btn-ghost"
                      style={{ fontSize: 12, flex: 1 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        const json = JSON.stringify(gen.profile, null, 2)
                        downloadBlob(new Blob([json], { type: 'application/json' }), `${gen.profile?.name || 'persona'}_profile.json`)
                      }}
                    >
                      ⬇️ Download JSON
                    </button>
                  </div>
                </>
              ) : (
                gen.variants.map((v, idx) => (
                  <div key={idx} style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65, fontSize: 13, color: 'var(--x-text)' }}>
                    {v.text}
                  </div>
                ))
              )}
            </div>
          ) : (
            // Tweets/replies/quotes: toggleable individual variants
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[0, 1, 2].map((index) => {
                const variant = gen.variants[index]
                const isOpen = expandedVariants.has(index)

                if (!variant) {
                  return (
                    <div key={index} className="gen-variant-card muted" style={{ opacity: 0.4 }}>
                      <p className="gen-variant-label">Variant {index + 1}</p>
                      <p className="gen-preview" style={{ color: 'var(--x-muted)', fontSize: 12 }}>
                        Unavailable
                      </p>
                    </div>
                  )
                }

                return (
                  <div key={index} className="gen-variant-card" style={{ overflow: 'hidden' }}>
                    {/* Variant toggle header */}
                    <div
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                      onClick={() => toggleVariant(index)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <p className="gen-variant-label" style={{ margin: 0 }}>Variant {index + 1}</p>
                        {variant.angle && (
                          <span style={{ fontSize: 10, color: 'var(--x-purple)', background: 'rgba(120,86,255,0.1)', borderRadius: 4, padding: '2px 6px' }}>
                            {variant.angle}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isOpen && (
                          <button
                            className="btn-ghost"
                            style={{ fontSize: 10, padding: '3px 8px' }}
                            onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(variant.text) }}
                          >
                            Copy
                          </button>
                        )}
                        <span style={{ color: 'var(--x-muted)', fontSize: 12, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none', display: 'inline-block' }}>
                          ▾
                        </span>
                      </div>
                    </div>

                    {/* Variant content */}
                    {isOpen && (
                      <div style={{ marginTop: 8, borderTop: '1px solid var(--x-border)', paddingTop: 8 }}>
                        <p className="gen-preview" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{variant.text}</p>
                        <p style={{ fontSize: 10, color: 'var(--x-muted)', marginTop: 6 }}>
                          {variant.char_count} chars
                        </p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Main Tab ───────────────────────────────────────────────────────────────────

export function GenerationsTab() {
  const [filter, setFilter]           = useState<FilterType>('all')
  const [generations, setGenerations] = useState<HistoryItem[]>([])
  const [dailyCount, setDailyCount]   = useState(0)
  const [dailyLimit, setDailyLimit]   = useState(20)
  const [historyError, setHistoryError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    const load = async () => {
      const settings = await getSettings()
      if (!active) return

      setDailyCount(settings.dailyCount)

      if (!isBackendConfigured()) {
        setGenerations([])
        setHistoryError('History requires backend database configuration.')
        return
      }

      try {
        const history = await getHistoryFromBackend(200)
        if (!active) return
        setGenerations(history)
        setHistoryError(null)
      } catch {
        if (!active) return
        setGenerations([])
        setHistoryError('History database is unavailable.')
      }

      try {
        const usage = await getUsageTodayWithBackend()
        if (!active || !usage) return
        setDailyCount(usage.generation_count)
        setDailyLimit(usage.limit)
      } catch {
        // Fall back to local usage when backend usage endpoint is unavailable.
      }
    }

    void load()
    return () => { active = false }
  }, [])

  const handleClearHistory = async () => {
    const confirmed = window.confirm('Clear generation history? This cannot be undone.')
    if (!confirmed) return
    if (!isBackendConfigured()) return

    try {
      await clearHistoryInBackend()
      setGenerations([])
      setHistoryError(null)
    } catch {
      setHistoryError('Could not clear history in database.')
    }
  }

  const filtered = filter === 'all'
    ? generations
    : generations.filter((g) => g.type === filter)

  const usagePct = Math.min((dailyCount / Math.max(1, dailyLimit)) * 100, 100)

  return (
    <div className="tab-content">
      {/* Usage bar */}
      <div className="x-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
          <span style={{ color: 'var(--x-text)', fontWeight: 600 }}>Daily Usage</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--x-muted)' }}>{dailyCount} / {dailyLimit}</span>
            <button
              className="btn-ghost"
              style={{ fontSize: 11, padding: '4px 8px' }}
              onClick={handleClearHistory}
              disabled={generations.length === 0}
            >
              Clear History
            </button>
          </div>
        </div>
        <div className="usage-bar-track">
          <div className="usage-bar-fill" style={{ width: `${usagePct}%` }} />
        </div>
        <p style={{ fontSize: 11, color: 'var(--x-muted)', marginTop: 6 }}>Resets daily at midnight</p>
      </div>

      {historyError && (
        <div className="x-card" style={{ marginBottom: 12, color: 'var(--x-red)', fontSize: 12 }}>
          {historyError}
        </div>
      )}

      {/* Filter chips */}
      <div className="filter-chips">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            className={`filter-chip${filter === f.value ? ' active' : ''}`}
            onClick={() => setFilter(f.value)}
          >
            {f.emoji} {f.label}
            {f.value !== 'all' && (
              <span style={{ marginLeft: 4, opacity: 0.7 }}>
                ({generations.filter((g) => g.type === f.value).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 12h18M3 6h18M3 18h18" />
          </svg>
          <p>No generations yet.<br />Start writing on X to see them here.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {filtered.map((gen) => (
            <GenItem key={gen.id} gen={gen} />
          ))}
        </div>
      )}
    </div>
  )
}
