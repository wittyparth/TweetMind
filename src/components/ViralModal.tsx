import { useEffect, useRef, useState } from 'react'
import { ErrorCard } from './ErrorCard'
import { SkeletonCard } from './SkeletonCard'

export type ViralFormat = 'short' | 'medium' | 'thread'

export type ViralVariant = {
  text: string
  angle: string
}

type ViralModalProps = {
  loading: boolean
  error: string | null
  variants: ViralVariant[]
  format: ViralFormat
  customPrompt: string
  canRestoreOriginal: boolean
  onClose: () => void
  onSelect: (value: string) => void
  onRegenerate: () => void
  onFormatChange: (value: ViralFormat) => void
  onCustomPromptChange: (value: string) => void
  onRestoreOriginal: () => void
}

const FORMAT_LABELS: Record<ViralFormat, { label: string; hint: string }> = {
  short: { label: 'Short', hint: '≤280' },
  medium: { label: 'Medium', hint: 'Thread-ready' },
  thread: { label: 'Thread', hint: 'Multi-tweet' },
}

function ViralVariantCard({
  variant,
  index,
  onSelect,
}: {
  variant: ViralVariant
  index: number
  onSelect: (text: string) => void
}) {
  const [text, setText] = useState(variant.text)
  const [copied, setCopied] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${ta.scrollHeight}px`
  }, [text])

  function handleCopy() {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const charColor =
    text.length > 280 ? 'var(--x-danger)' :
    text.length > 240 ? '#f59e0b' :
    'var(--x-text-muted)'

  return (
    <article className="tweetmind-variant-card">
      {/* Angle */}
      {variant.angle ? (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--x-text-dim)]">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          {variant.angle}
        </p>
      ) : null}

      {/* Editable textarea */}
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--x-text)] focus:outline-none"
        style={{ minHeight: '64px', border: 'none', padding: 0 }}
        aria-label={`Viral variant ${index + 1}`}
      />

      {/* Footer */}
      <div className="mt-2 flex items-center justify-between gap-2 pt-2 border-t border-[var(--x-border-soft)]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="tweetmind-muted-btn px-3 py-1.5 text-xs"
          >
            {copied ? (
              <span className="flex items-center gap-1 text-[var(--x-success)]">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                Copied!
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Copy
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelect(text)}
            className="tweetmind-primary-btn px-3 py-1.5 text-xs"
            data-tweetmind-viral-select={variant.text}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            Use in composer
          </button>
        </div>
        <span className="text-[11px] font-medium" style={{ color: charColor }}>
          {text.length}/280
        </span>
      </div>
    </article>
  )
}

export function ViralModal({
  loading,
  error,
  variants,
  format,
  customPrompt,
  canRestoreOriginal,
  onClose,
  onSelect,
  onRegenerate,
  onFormatChange,
  onCustomPromptChange,
  onRestoreOriginal,
}: ViralModalProps) {
  return (
    <section
      className="tweetmind-reply-modal mt-2 p-4 text-[var(--x-text)]"
      data-tweetmind-viral-root
    >
      {/* Header */}
      <header className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="flex items-center justify-center rounded-lg"
            style={{ width: 26, height: 26, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.25)' }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold">Make It Viral</h3>
        </div>
        <button type="button" onClick={onClose} className="tweetmind-muted-btn px-2.5 py-1 text-xs">
          ✕
        </button>
      </header>

      {/* Format selector */}
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-[var(--x-border)] bg-[var(--x-bg)] p-1">
        {(Object.keys(FORMAT_LABELS) as ViralFormat[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onFormatChange(f)}
            className={`flex flex-col items-center rounded-lg px-1 py-1.5 transition-all ${
              format === f
                ? 'bg-amber-500/90 text-white shadow-[0_1px_6px_rgba(245,158,11,0.3)]'
                : 'text-[var(--x-text-dim)] hover:text-[var(--x-text)]'
            }`}
          >
            <span className="text-xs font-semibold">{FORMAT_LABELS[f].label}</span>
            <span className={`text-[9px] ${format === f ? 'text-amber-100' : 'text-[var(--x-text-muted)]'}`}>
              {FORMAT_LABELS[f].hint}
            </span>
          </button>
        ))}
      </div>

      {/* Custom prompt */}
      <div className="mb-3">
        <input
          value={customPrompt}
          onChange={(event) => onCustomPromptChange(event.target.value)}
          placeholder="Optional direction (e.g. make this punchier, add a hook…)"
          className="tweetmind-input text-xs"
        />
      </div>

      {/* Results */}
      {loading ? (
        <div className="space-y-2.5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : null}

      {!loading && error ? <ErrorCard message={error} onRetry={onRegenerate} /> : null}

      {!loading && !error && variants.length > 0 ? (
        <div className="space-y-2.5">
          {variants.map((variant, index) => (
            <ViralVariantCard
              key={`${variant.text.slice(0, 20)}-${index}`}
              variant={variant}
              index={index}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}

      {/* Footer actions */}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onRegenerate}
          className="tweetmind-muted-btn flex-1 py-2 text-xs"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1" aria-hidden="true">
            <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
          </svg>
          Regenerate
        </button>
        {canRestoreOriginal ? (
          <button
            type="button"
            onClick={onRestoreOriginal}
            className="tweetmind-muted-btn px-3 py-2 text-xs"
            data-tweetmind-restore-original
          >
            ← Original
          </button>
        ) : null}
      </div>
    </section>
  )
}
