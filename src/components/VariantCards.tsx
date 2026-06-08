import { useState } from 'react'
import type { Variant } from '../lib/storage'

interface VariantCardsProps {
  variants: Variant[]
  selectedIndex: number | null
  onSelect: (index: number) => void
  onCopy: (text: string) => void
  onUse: (text: string) => void
  useLabel?: string
}

const ANGLE_CLASSES: Record<string, string> = {
  contrarian:  'tm-angle-contrarian',
  relatable:   'tm-angle-relatable',
  insightful:  'tm-angle-insightful',
  witty:       'tm-angle-witty',
  analytical:  'tm-angle-analytical',
  agreeable:   'tm-angle-agreeable',
}

function getAngleClass(angle: string): string {
  const key = angle.toLowerCase().split(' ')[0]
  return ANGLE_CLASSES[key] || 'tm-angle-insightful'
}

const CopyIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <polyline points="20 6 9 17 4 12" />
  </svg>
)

const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg
    width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
    style={{ transition: 'transform 0.2s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
)

export function VariantCards({
  variants,
  selectedIndex,
  onSelect,
  onCopy,
  onUse,
  useLabel = 'Use This',
}: VariantCardsProps) {
  // First variant starts expanded so user immediately sees content
  const [openSet, setOpenSet] = useState<Set<number>>(new Set([0]))

  function toggleOpen(i: number) {
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(i)) {
        next.delete(i)
      } else {
        next.add(i)
      }
      return next
    })
  }

  return (
    <div className="tm-variants">
      {variants.map((variant, i) => {
        const isSelected = selectedIndex === i
        const isOpen = openSet.has(i)
        const isOver = variant.charCount > 280

        // Preview: first 60 chars of text when collapsed
        const preview = variant.text.slice(0, 70) + (variant.text.length > 70 ? '…' : '')

        return (
          <div
            key={i}
            className={`tm-variant-card${isSelected ? ' selected' : ''}`}
          >
            {/* Header row — always visible, click to toggle */}
            <div
              className="tm-variant-header"
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => {
                toggleOpen(i)
                onSelect(i)
              }}
            >
              <span className="tm-variant-num">Variant {i + 1}</span>
              <span className={`tm-angle-badge ${getAngleClass(variant.angle)}`}>
                {variant.angle}
              </span>
              <span style={{ marginLeft: 'auto', color: 'var(--x-muted)' }}>
                <ChevronIcon open={isOpen} />
              </span>
            </div>

            {/* Collapsed preview */}
            {!isOpen && (
              <p
                style={{
                  fontSize: 12,
                  color: 'var(--x-muted)',
                  margin: '5px 0 0',
                  lineHeight: 1.4,
                  cursor: 'pointer',
                }}
                onClick={() => { toggleOpen(i); onSelect(i) }}
              >
                {preview}
              </p>
            )}

            {/* Expanded content */}
            {isOpen && (
              <>
                <p className="tm-variant-text">{variant.text}</p>
                <div className="tm-variant-actions">
                  <span className={`tm-char-count${isOver ? ' over' : ''}`}>
                    {variant.charCount}/280
                  </span>
                  <button
                    className="tm-action-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      onCopy(variant.text)
                    }}
                    title="Copy to clipboard"
                  >
                    <CopyIcon />
                    Copy
                  </button>
                  <button
                    className="tm-action-btn primary"
                    onClick={(e) => {
                      e.stopPropagation()
                      onUse(variant.text)
                    }}
                    title={useLabel}
                  >
                    <CheckIcon />
                    {useLabel}
                  </button>
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
