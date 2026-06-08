import { useState, useCallback, useEffect } from 'react'
import { generateVariants } from '../lib/llm'
import { ensureExtensionContextActive, toUserFriendlyRuntimeError } from '../lib/runtime'
import { getVoiceProfile, getPersonas, getActivePersonaId } from '../lib/storage'
import type { Persona, Variant } from '../lib/storage'
import { VariantCards } from './VariantCards'
import { SkeletonCard } from './SkeletonCard'
import { ErrorCard } from './ErrorCard'
import { PersonaSelector } from './PersonaSelector'

interface ReplyPanelProps {
  originalTweet: string
  topComments?: string
  onClose: () => void
  onInsert: (text: string) => void
}

// Tone affects length target in backend prompt:
// witty → 5-15 words, casual → 15-35, bold → 20-45, professional → 25-55
const TONES = ['Witty', 'Casual', 'Bold', 'Professional', 'Relatable', 'Contrarian']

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

export function ReplyPanel({ originalTweet, onClose, onInsert }: ReplyPanelProps) {
  const [tone, setTone]             = useState('Witty')
  const [prompt, setPrompt]         = useState('')
  const [state, setState]           = useState<PanelState>('idle')
  const [variants, setVariants]     = useState<Variant[]>([])
  const [selected, setSelected]     = useState<number | null>(null)
  const [error, setError]           = useState('')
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

      // For reply mode: raw_input = original tweet being replied to.
      // Any custom instructions go as custom_prompt.
      const { variants: v } = await generateVariants(originalTweet || 'Reply to this tweet', {
        mode: 'reply',
        outputMode: 'short',
        profile,
        tone: tone.toLowerCase(),
        customPrompt: prompt || undefined,
        personaModeName: activePersona?.name,
      })
      setVariants(v)
      setState('results')
    } catch (err: unknown) {
      const msg = toUserFriendlyRuntimeError(err)
      setError(msg)
      setState('error')
    }
  }, [tone, prompt, originalTweet, activePersona])

  return (
    <div className="tm-panel" style={{ margin: '8px 0' }}>
      {/* Header */}
      <div className="tm-panel-header">
        <div className="tm-panel-logo">✦</div>
        <span className="tm-panel-title">TweetMind — AI Reply</span>
        <button className="tm-panel-close" onClick={onClose} title="Close">
          <CloseIcon />
        </button>
      </div>

      {/* Persona selector */}
      <div className="tm-persona-row">
        <PersonaSelector compact={false} onPersonaChange={setActivePersona} />
      </div>

      {/* Context tweet */}
      {originalTweet ? (
        <div className="tm-context-tweet">
          <div className="tm-context-label">Replying to</div>
          <div className="tm-context-text">{originalTweet}</div>
        </div>
      ) : (
        <div className="tm-context-tweet tm-context-warning">
          <div className="tm-context-label">⚠️ No tweet context detected</div>
          <div className="tm-context-text" style={{ fontSize: 12, color: 'var(--x-muted)' }}>
            AI will generate a general reply. Open the reply dialog directly on X for best results.
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="tm-controls" style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: 0 }}>
        {/* Row: Tone Grid */}
        <div className="tm-control-group">
          <label className="tm-control-label">Reply Tone</label>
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
          placeholder="Optional instructions… e.g. 'agree but add nuance', 'be funny about this'"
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
            <><SparkleIcon /> Generate Viral Replies</>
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
            useLabel="Post Reply"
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
