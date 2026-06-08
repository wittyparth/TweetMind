import { useState, useCallback, useEffect } from 'react'
import { generateVariants } from '../lib/llm'
import { ensureExtensionContextActive, toUserFriendlyRuntimeError } from '../lib/runtime'
import { getVoiceProfile, getPersonas, getActivePersonaId } from '../lib/storage'
import type { Persona, Variant } from '../lib/storage'
import { VariantCards } from './VariantCards'
import { SkeletonCard } from './SkeletonCard'
import { ErrorCard } from './ErrorCard'
import { PersonaSelector } from './PersonaSelector'

interface QuotePanelProps {
  quotedTweet: string
  onClose: () => void
  onInsert: (text: string) => void
}

// Tone affects the angle guidance in the backend:
// witty → ironic/absurd, contrarian → challenges premise,
// analytical → adds framework, relatable → shared experience
const TONES = ['Witty', 'Contrarian', 'Analytical', 'Relatable', 'Bold', 'Agreeable']

const SparkleIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2L9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5L12 2z"/>
  </svg>
)

const RefreshIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
    <path d="M21 3v5h-5"/>
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
    <path d="M8 16H3v5"/>
  </svg>
)

const CloseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
)

type PanelState = 'idle' | 'loading' | 'results' | 'error'

export function QuotePanel({ quotedTweet, onClose, onInsert }: QuotePanelProps) {
  const [tone, setTone]           = useState('Witty')
  const [prompt, setPrompt]       = useState('')
  const [state, setState]         = useState<PanelState>('idle')
  const [variants, setVariants]   = useState<Variant[]>([])
  const [selected, setSelected]   = useState<number | null>(null)
  const [error, setError]         = useState('')
  const [activePersona, setActivePersona] = useState<Persona | null>(null)

  // Load active persona on mount
  useEffect(() => {
    async function load() {
      const [personas, activeId] = await Promise.all([getPersonas(), getActivePersonaId()])
      if (activeId) {
        const found = personas.find((p) => p.id === activeId) ?? null
        setActivePersona(found)
      }
    }
    load()
  }, [])

  const generate = useCallback(async () => {
    setState('loading')
    setError('')
    setSelected(null)
    try {
      ensureExtensionContextActive()

      // Profile: prefer active persona
      const ownProfile = await getVoiceProfile()
      const profile = activePersona?.profile ?? ownProfile

      // For quote mode: raw_input = the quoted tweet text.
      // Optional user angle goes in custom_prompt.
      const { variants: v } = await generateVariants(
        quotedTweet || 'I am quoting this tweet',
        {
          mode: 'quote',
          outputMode: 'short',
          profile,
          tone: tone.toLowerCase(),
          customPrompt: prompt || undefined,
          personaModeName: activePersona?.name,
        }
      )
      setVariants(v)
      setState('results')
    } catch (err: unknown) {
      const msg = toUserFriendlyRuntimeError(err)
      setError(msg)
      setState('error')
    }
  }, [tone, prompt, quotedTweet, activePersona])

  return (
    <div className="tm-panel" style={{ margin: '8px 0' }}>
      {/* Header */}
      <div className="tm-panel-header">
        <div className="tm-panel-logo">✦</div>
        <span className="tm-panel-title">TweetMind — Quote Tweet</span>
        <button className="tm-panel-close" onClick={onClose} title="Close">
          <CloseIcon />
        </button>
      </div>

      {/* Persona selector */}
      <div className="tm-persona-row">
        <PersonaSelector compact={false} onPersonaChange={setActivePersona} />
      </div>

      {/* Quoted tweet context */}
      {quotedTweet ? (
        <div className="tm-context-tweet tm-context-quote">
          <div className="tm-context-label">💬 Quoting</div>
          <div className="tm-context-text">{quotedTweet}</div>
        </div>
      ) : (
        <div className="tm-context-tweet tm-context-warning">
          <div className="tm-context-label">⚠️ Quoted tweet not detected</div>
          <div className="tm-context-text" style={{ fontSize: 12, color: 'var(--x-muted)' }}>
            Paste the tweet text in the instructions box below for better results.
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="tm-controls" style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: 0 }}>
        {/* Row: Angle Grid */}
        <div className="tm-control-group">
          <label className="tm-control-label">Quote Angle</label>
          <div className="tm-grid-selector col-3">
            {TONES.map((t) => (
              <div
                key={t}
                className={`tm-grid-card ${tone === t ? 'active' : ''}`}
                onClick={() => setTone(t)}
                style={{ padding: '8px 10px', justifyContent: 'center', textAlign: 'center' }}
              >
                <span className="tm-grid-card-title">{t}</span>
              </div>
            ))}
          </div>
        </div>

        <textarea
          className="tm-textarea tm-textarea-premium"
          placeholder="Optional: your angle or key point to add…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          style={{ marginBottom: '4px' }}
        />
      </div>

      {/* Generate button */}
      <div style={{ padding: '8px 12px 14px' }}>
        <button
          className="tm-generate-btn-premium"
          onClick={generate}
          disabled={state === 'loading'}
          style={{ margin: 0 }}
        >
          {state === 'loading' ? (
            <span className="tm-loading-dots">Generating</span>
          ) : (
            <><SparkleIcon /> Generate Viral Quotes</>
          )}
        </button>
      </div>

      {/* Results */}
      {state === 'loading' && (
        <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
      )}

      {state === 'results' && variants.length > 0 && (
        <>
          <VariantCards
            variants={variants}
            selectedIndex={selected}
            onSelect={setSelected}
            onCopy={(text) => navigator.clipboard.writeText(text)}
            onUse={onInsert}
            useLabel="Add Quote"
          />
          <div className="tm-panel-footer">
            <button className="tm-regen-btn" onClick={generate}>
              <RefreshIcon /> Regenerate
            </button>
          </div>
        </>
      )}

      {state === 'error' && (
        <ErrorCard message={error} onRetry={generate} />
      )}
    </div>
  )
}
