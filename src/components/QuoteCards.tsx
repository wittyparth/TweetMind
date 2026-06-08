import { useEffect, useRef, useState } from 'react'
import { ErrorCard } from './ErrorCard'
import { SkeletonCard } from './SkeletonCard'

export type QuoteVariant = {
  text: string
  angle: string
}

type QuoteCardsProps = {
  loading: boolean
  variants: QuoteVariant[]
  customPrompt: string
  error: string | null
  onSelect: (value: string) => void
  onRegenerate: () => void
  onCustomPromptChange: (value: string) => void
}

function QuoteVariantCard({
  variant,
  index,
  onSelect,
}: {
  variant: QuoteVariant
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
    <article className="tweetmind-variant-card" data-tweetmind-quote-root>
      {variant.angle ? (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--x-text-dim)]">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          {variant.angle}
        </p>
      ) : null}

      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--x-text)] focus:outline-none"
        style={{ minHeight: '56px', border: 'none', padding: 0 }}
        aria-label={`Quote variant ${index + 1}`}
      />

      <div className="mt-2 flex items-center justify-between gap-2 pt-2 border-t border-[var(--x-border-soft)]">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={handleCopy} className="tweetmind-muted-btn px-3 py-1.5 text-xs">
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
            aria-label={`Use quote variant ${index + 1}`}
            data-tweetmind-quote-select={variant.text}
            onClick={() => onSelect(text)}
            className="tweetmind-primary-btn px-3 py-1.5 text-xs"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            Use this quote
          </button>
        </div>
        <span className="text-[11px] font-medium" style={{ color: charColor }}>
          {text.length}/280
        </span>
      </div>
    </article>
  )
}

export function QuoteCards({
  loading,
  variants,
  customPrompt,
  error,
  onSelect,
  onRegenerate,
  onCustomPromptChange,
}: QuoteCardsProps) {
  return (
    <section
      className="tweetmind-reply-modal mt-2 p-4 text-[var(--x-text)]"
      data-tweetmind-quote-root
    >
      {/* Header */}
      <header className="mb-3 flex items-center gap-2">
        <div
          className="flex items-center justify-center rounded-lg"
          style={{ width: 26, height: 26, background: 'rgba(124,58,237,0.12)', border: '1px solid rgba(124,58,237,0.25)' }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/>
            <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>
          </svg>
        </div>
        <h3 className="text-sm font-semibold">Quote Tweet Generator</h3>
      </header>

      {/* Custom prompt */}
      <div className="mb-3">
        <input
          placeholder="Add direction (e.g. make it punchier, add your POV…)"
          value={customPrompt}
          onChange={(event) => onCustomPromptChange(event.target.value)}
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
            <QuoteVariantCard
              key={`${variant.text.slice(0, 20)}-${index}`}
              variant={variant}
              index={index}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}

      <button
        type="button"
        onClick={onRegenerate}
        className="tweetmind-muted-btn mt-3 w-full py-2 text-xs"
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1" aria-hidden="true">
          <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
        Regenerate
      </button>
    </section>
  )
}
