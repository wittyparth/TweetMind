import { useEffect, useState } from 'react'
import {
  clearHistory,
  deleteHistoryItem,
  formatRelativeTime,
  getHistory,
  type HistoryItem,
  type HistoryItemType,
} from '../lib/history'

const TYPE_LABELS: Record<HistoryItemType, string> = {
  reply: 'Reply',
  quote: 'Quote',
  viral: 'Viral',
  thread: 'Thread',
}

const TYPE_COLORS: Record<HistoryItemType, string> = {
  reply: '#1d9bf0',
  quote: '#7c3aed',
  viral: '#f59e0b',
  thread: '#00ba7c',
}

function TypeBadge({ type }: { type: HistoryItemType }) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
      style={{
        background: `${TYPE_COLORS[type]}18`,
        color: TYPE_COLORS[type],
        border: `1px solid ${TYPE_COLORS[type]}33`,
      }}
    >
      {TYPE_LABELS[type]}
    </span>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  function handleCopy() {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="tweetmind-muted-btn px-2.5 py-1 text-[11px]"
      aria-label="Copy to clipboard"
    >
      {copied ? (
        <span className="flex items-center gap-1 text-[var(--x-success)]">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          Copied
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          Copy
        </span>
      )}
    </button>
  )
}

function HistoryCard({
  item,
  onDelete,
}: {
  item: HistoryItem
  onDelete: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <article className="tweetmind-variant-card group">
      {/* Header row */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <TypeBadge type={item.type} />
          <span className="text-[11px] text-[var(--x-text-muted)] shrink-0">
            {formatRelativeTime(item.createdAt)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onDelete(item.id)}
          className="opacity-0 group-hover:opacity-100 transition-opacity text-[var(--x-text-muted)] hover:text-[var(--x-danger)] p-1 rounded-full"
          aria-label="Delete history item"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Main text */}
      <p className="text-sm leading-relaxed text-[var(--x-text)] mb-1 line-clamp-3">
        {item.text}
      </p>

      {item.angle ? (
        <p className="text-[11px] text-[var(--x-text-dim)] italic mb-2">{item.angle}</p>
      ) : null}

      {/* Source tweet context (collapsible) */}
      {item.sourceText ? (
        <div className="mb-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 text-[11px] text-[var(--x-text-muted)] hover:text-[var(--x-text-dim)] transition-colors"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transform: expanded ? 'rotate(90deg)' : 'rotate(0)', transition: '120ms' }}
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
            Source tweet
          </button>
          {expanded ? (
            <p className="mt-1.5 rounded-lg border border-[var(--x-border-soft)] bg-[var(--x-bg)] px-3 py-2 text-[11px] text-[var(--x-text-dim)] leading-relaxed">
              {item.sourceText}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Actions */}
      <div className="flex items-center gap-2">
        <CopyButton text={item.text} />
        <span className="text-[11px] text-[var(--x-text-muted)] ml-auto">
          {item.text.length} chars
        </span>
      </div>
    </article>
  )
}

export function HistoryTab() {
  const [items, setItems] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<HistoryItemType | 'all'>('all')
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    void getHistory().then((data) => {
      setItems(data)
      setLoading(false)
    })
  }, [])

  async function handleDelete(id: string) {
    await deleteHistoryItem(id)
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  async function handleClearAll() {
    if (!confirmClear) {
      setConfirmClear(true)
      setTimeout(() => setConfirmClear(false), 3000)
      return
    }
    await clearHistory()
    setItems([])
    setConfirmClear(false)
  }

  const filtered =
    filter === 'all' ? items : items.filter((item) => item.type === filter)

  const filterOptions: Array<{ value: HistoryItemType | 'all'; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'reply', label: 'Replies' },
    { value: 'quote', label: 'Quotes' },
    { value: 'viral', label: 'Viral' },
    { value: 'thread', label: 'Threads' },
  ]

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--x-text)]">Generation history</h2>
          <p className="text-xs text-[var(--x-text-dim)] mt-0.5">{items.length} items stored</p>
        </div>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => void handleClearAll()}
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
              confirmClear
                ? 'border-[var(--x-danger)] text-[var(--x-danger)] bg-[var(--x-danger-bg)]'
                : 'border-[var(--x-border)] text-[var(--x-text-muted)] hover:text-[var(--x-danger)] hover:border-[var(--x-danger)]'
            }`}
          >
            {confirmClear ? 'Confirm clear' : 'Clear all'}
          </button>
        ) : null}
      </div>

      {/* Filter pills */}
      {items.length > 0 ? (
        <div className="flex gap-1.5 flex-wrap">
          {filterOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilter(opt.value)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors border ${
                filter === opt.value
                  ? 'bg-[var(--x-brand)] border-[var(--x-brand)] text-white'
                  : 'border-[var(--x-border)] text-[var(--x-text-dim)] hover:border-[var(--x-text-dim)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="tweetmind-skeleton h-24" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center">
          <div
            className="mx-auto mb-3 flex items-center justify-center rounded-2xl"
            style={{
              width: 48,
              height: 48,
              background: 'rgba(29,155,240,0.08)',
              border: '1px solid rgba(29,155,240,0.15)',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--x-brand)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
            </svg>
          </div>
          <p className="text-sm font-medium text-[var(--x-text)]">No history yet</p>
          <p className="mt-1 text-xs text-[var(--x-text-dim)]">
            Your generated replies, quotes, and viral posts will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <HistoryCard key={item.id} item={item} onDelete={(id) => void handleDelete(id)} />
          ))}
        </div>
      )}
    </section>
  )
}
