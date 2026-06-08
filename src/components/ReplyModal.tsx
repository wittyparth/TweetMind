import { useEffect, useRef, useState } from 'react'

import { ErrorCard } from './ErrorCard'
import { SkeletonCard } from './SkeletonCard'

export type ReplyMode = 'reply' | 'quote'

export type ReplyVariant = {
  text: string
  angle: string
}

type ReplyModalProps = {
  loading: boolean
  error: string | null
  variants: ReplyVariant[]
  mode: ReplyMode
  customPrompt: string
  isPinned: boolean
  onPinToggle: () => void
  onClose: () => void
  onRegenerate: () => void
  onModeChange: (mode: ReplyMode) => void
  onCustomPromptChange: (value: string) => void
  onCopy: (text: string) => void
  onReply: (text: string) => void
}

function VariantCard({
  variant,
  index,
  onCopy,
  onReply,
}: {
  variant: ReplyVariant
  index: number
  onCopy: (text: string) => void
  onReply: (text: string) => void
}) {
  const [text, setText] = useState(variant.text)
  const [copied, setCopied] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Auto-grow textarea
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${ta.scrollHeight}px`
  }, [text])

  function handleCopy() {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      onCopy(text)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const charColor =
    text.length > 280 ? 'var(--x-danger)' :
    text.length > 240 ? '#f59e0b' :
    'var(--x-text-muted)'

  return (
    <article className="tweetmind-variant-card">
      {/* Angle label */}
      {variant.angle ? (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--x-text-dim)]">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          {variant.angle}
        </p>
      ) : null}

      {/* Editable text area */}
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--x-text)] focus:outline-none"
        style={{ minHeight: '60px', border: 'none', padding: 0 }}
        aria-label={`Variant ${index + 1} text`}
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
            onClick={() => onReply(text)}
            className="tweetmind-primary-btn px-3 py-1.5 text-xs"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>
            </svg>
            Use this reply
          </button>
        </div>
        <span className="text-[11px] font-medium" style={{ color: charColor }}>
          {text.length}/280
        </span>
      </div>
    </article>
  )
}

export function ReplyModal({
  loading,
  error,
  variants,
  mode,
  customPrompt,
  isPinned,
  onPinToggle,
  onClose,
  onRegenerate,
  onModeChange,
  onCustomPromptChange,
  onCopy,
  onReply,
}: ReplyModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isPinned && event.key === 'Escape') {
        onClose()
      }
    }

    function onMouseDown(event: MouseEvent) {
      const target = event.target as Node | null
      if (!target || !modalRef.current) {
        return
      }
      if (!isPinned && !modalRef.current.contains(target)) {
        onClose()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [isPinned, onClose])

  return (
    <section
      ref={modalRef}
      data-testid="tweetmind-reply-modal"
      className="tweetmind-reply-modal mt-2 w-full max-w-[680px] p-4 text-[var(--x-text)]"
    >
      {/* Header */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className="flex items-center justify-center rounded-lg"
            style={{ width: 26, height: 26, background: 'rgba(29,155,240,0.12)', border: '1px solid rgba(29,155,240,0.2)' }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--x-brand)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
          </div>
          <h3 className="text-sm font-semibold">AI Reply Composer</h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={isPinned ? 'Unpin modal' : 'Pin modal'}
            onClick={onPinToggle}
            className={`rounded-full px-2.5 py-1 text-xs flex items-center gap-1 ${
              isPinned
                ? 'bg-[var(--x-brand)] text-white'
                : 'tweetmind-muted-btn'
            }`}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill={isPinned ? 'white' : 'none'} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17z"/>
            </svg>
            {isPinned ? 'Pinned' : 'Pin'}
          </button>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="tweetmind-muted-btn px-2.5 py-1 text-xs"
          >
            ✕
          </button>
        </div>
      </header>

      {/* Mode toggle */}
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-[var(--x-border)] bg-[var(--x-bg)] p-1 text-xs">
        <button
          type="button"
          onClick={() => onModeChange('reply')}
          className={`rounded-lg px-2 py-1.5 font-medium transition-all ${
            mode === 'reply'
              ? 'bg-[var(--x-brand)] text-white shadow-[0_1px_6px_rgba(29,155,240,0.3)]'
              : 'text-[var(--x-text-dim)] hover:text-[var(--x-text)]'
          }`}
        >
          Reply
        </button>
        <button
          type="button"
          onClick={() => onModeChange('quote')}
          className={`rounded-lg px-2 py-1.5 font-medium transition-all ${
            mode === 'quote'
              ? 'bg-[var(--x-brand)] text-white shadow-[0_1px_6px_rgba(29,155,240,0.3)]'
              : 'text-[var(--x-text-dim)] hover:text-[var(--x-text)]'
          }`}
        >
          Quote Tweet
        </button>
      </div>

      {/* Custom prompt */}
      <div className="mb-3">
        <input
          value={customPrompt}
          onChange={(event) => onCustomPromptChange(event.target.value)}
          className="tweetmind-input text-xs"
          placeholder="Optional prompt (e.g. make it funny, be more concise…)"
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
            <VariantCard
              key={`${variant.text.slice(0, 20)}-${index}`}
              variant={variant}
              index={index}
              onCopy={onCopy}
              onReply={onReply}
            />
          ))}
        </div>
      ) : null}

      {/* Regenerate */}
      <button
        type="button"
        onClick={onRegenerate}
        className="tweetmind-muted-btn mt-3 w-full py-2 text-xs"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
        Regenerate
      </button>
    </section>
  )
}
