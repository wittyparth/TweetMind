import { useState, useCallback, useEffect } from 'react'
import { generateVariants } from '../lib/llm'
import { ensureExtensionContextActive, toUserFriendlyRuntimeError } from '../lib/runtime'
import {
  getVoiceProfile,
  getPersonas,
  getActivePersonaId,
  getTopTweetSamples,
} from '../lib/storage'
import type { Persona, Variant } from '../lib/storage'
import { VariantCards } from './VariantCards'
import { SkeletonCard } from './SkeletonCard'
import { ErrorCard } from './ErrorCard'
import { PersonaSelector } from './PersonaSelector'

interface TweetComposerPanelProps {
  onClose: () => void
  onInsert: (text: string) => void
}

// Research-backed viral content types
const CONTENT_TYPES = [
  { value: 'TYPE_01', label: '💎 High Value Knowledge',   goal: 'bookmarks' },
  { value: 'TYPE_02', label: '📋 Curated Resources',      goal: 'bookmarks' },
  { value: 'TYPE_03', label: '⚡ News Reaction',          goal: 'quotes'    },
  { value: 'TYPE_04', label: '😂 Meme / Relatable',       goal: 'likes'     },
  { value: 'TYPE_05', label: '🎯 Novel Take',             goal: 'quotes'    },
  { value: 'TYPE_06', label: '📖 Personal Story',         goal: 'follows'   },
  { value: 'TYPE_07', label: '🔥 Contrarian Take',        goal: 'replies'   },
  { value: 'TYPE_08', label: '🏆 Achievement Flex',       goal: 'follows'   },
  { value: 'TYPE_09', label: '🤝 Relatable Experience',   goal: 'likes'     },
  { value: 'TYPE_10', label: '🔮 Bold Prediction',        goal: 'quotes'    },
  { value: 'TYPE_11', label: '🎓 Teach in Public',        goal: 'bookmarks' },
  { value: 'TYPE_12', label: '↕️ Before / After',         goal: 'reposts'   },
  { value: 'TYPE_13', label: '💔 Honest Failure',         goal: 'follows'   },
  { value: 'TYPE_14', label: '⚖️ Comparison / Contrast', goal: 'bookmarks' },
  { value: 'TYPE_15', label: '📜 Compiled List',          goal: 'bookmarks' },
]

const PRIMARY_GOALS = [
  { value: 'likes',     label: '❤️ Likes',      hint: 'Emotional resonance' },
  { value: 'reposts',   label: '🔁 Reposts',    hint: 'Social currency'     },
  { value: 'replies',   label: '💬 Replies',    hint: 'Start conversation'  },
  { value: 'bookmarks', label: '🔖 Bookmarks',  hint: 'High value content'  },
  { value: 'quotes',    label: '💭 Quotes',     hint: 'Strong opinions'     },
  { value: 'follows',   label: '➕ Follows',    hint: 'Show depth'          },
]

const EMOTIONS = [
  { value: 'awe',       label: '🌟 Awe'       },
  { value: 'amusement', label: '😄 Amusement' },
  { value: 'surprise',  label: '😮 Surprise'  },
  { value: 'excitement',label: '🚀 Excitement'},
]

const FORMATS = [
  { value: 'short',  label: 'Short (280)'    },
  { value: 'medium', label: 'Medium (500-800)'},
  { value: 'thread', label: 'Thread'          },
]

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

export function TweetComposerPanel({ onClose, onInsert }: TweetComposerPanelProps) {
  const [contentType, setContentType] = useState(CONTENT_TYPES[0].value)
  const [primaryGoal, setPrimaryGoal] = useState(PRIMARY_GOALS[0].value)
  const [emotion, setEmotion]         = useState(EMOTIONS[0].value)
  const [format, setFormat]           = useState<'short' | 'medium' | 'thread'>('short')
  const [prompt, setPrompt]           = useState('')
  const [state, setState]             = useState<PanelState>('idle')
  const [variants, setVariants]       = useState<Variant[]>([])
  const [selected, setSelected]       = useState<number | null>(null)
  const [error, setError]             = useState('')
  const [activePersona, setActivePersona] = useState<Persona | null>(null)

  // Auto-set primary goal from content type selection
  useEffect(() => {
    const ct = CONTENT_TYPES.find((c) => c.value === contentType)
    if (ct) {
      setPrimaryGoal(ct.goal)
    }
  }, [contentType])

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
    const rawIdea = prompt.trim()
    if (!rawIdea) {
      setError('Enter what this tweet should be about first.')
      setState('error')
      return
    }

    setState('loading')
    setError('')
    setSelected(null)

    try {
      ensureExtensionContextActive()

      // Load profile: prefer active persona, fall back to own voice
      const ownProfile = await getVoiceProfile()
      const profile = activePersona?.profile ?? ownProfile

      // Load few-shot examples (top tweet samples from last analysis)
      const topSamples = await getTopTweetSamples()
      const fewShotExamples = topSamples.slice(0, 3).map((s) => s.text)

      const { variants: v } = await generateVariants(rawIdea, {
        mode: 'tweet',
        outputMode: format,
        profile,
        contentType,
        primaryGoal,
        emotion,
        fewShotExamples,
        personaModeName: activePersona?.name,
      })
      setVariants(v)
      setState('results')
    } catch (err: unknown) {
      const msg = toUserFriendlyRuntimeError(err)
      setError(msg)
      setState('error')
    }
  }, [contentType, primaryGoal, emotion, format, prompt, activePersona])

  const handleCopy = (text: string, _idx: number) => {
    navigator.clipboard.writeText(text)
  }

  return (
    <div className="tm-panel" style={{ margin: '8px 0' }}>
      {/* Header */}
      <div className="tm-panel-header">
        <div className="tm-panel-logo">✦</div>
        <span className="tm-panel-title">TweetMind — Make it Viral</span>
        <button className="tm-panel-close" onClick={onClose} title="Close">
          <CloseIcon />
        </button>
      </div>

      {/* Persona Selector */}
      <div className="tm-persona-row">
        <PersonaSelector
          compact={false}
          onPersonaChange={setActivePersona}
        />
      </div>

      {/* Viral Controls */}
      <div className="tm-controls" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Row 1: Content Type Options */}
        <div className="tm-control-group">
          <label className="tm-control-label">Story Pattern & Content Type</label>
          <select
            className="tm-select-premium"
            value={contentType}
            onChange={(e) => setContentType(e.target.value)}
            title="Content type determines the viral pattern"
          >
            {CONTENT_TYPES.map((ct) => (
              <option key={ct.value} value={ct.value}>{ct.label}</option>
            ))}
          </select>
        </div>

        {/* Row 2: Format Segmented Control */}
        <div className="tm-control-group">
          <label className="tm-control-label">Length & Format</label>
          <div className="tm-segmented-control">
            <div 
              className="tm-segment-bg" 
              style={{
                width: '33.33%', 
                transform: `translateX(${format === 'short' ? 0 : format === 'medium' ? 100 : 200 }%)`
              }} 
            />
            {FORMATS.map((f) => (
              <div
                key={f.value}
                className={`tm-segment ${format === f.value ? 'active' : ''}`}
                onClick={() => setFormat(f.value as typeof format)}
              >
                {f.label.split(' ')[0]} {/* Just Short/Medium/Thread */}
              </div>
            ))}
          </div>
        </div>

        {/* Row 3: Primary Goal Grid */}
        <div className="tm-control-group">
          <label className="tm-control-label">Primary Goal Optimization</label>
          <div className="tm-grid-selector col-3">
            {PRIMARY_GOALS.map((g) => {
              const [icon, ...rest] = g.label.split(' ')
              const title = rest.join(' ')
              return (
                <div
                  key={g.value}
                  className={`tm-grid-card ${primaryGoal === g.value ? 'active' : ''}`}
                  onClick={() => setPrimaryGoal(g.value)}
                  title={g.hint}
                >
                  <span className="tm-grid-card-icon">{icon}</span>
                  <span className="tm-grid-card-title">{title}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Row 4: Emotion chips */}
        <div className="tm-control-group">
          <label className="tm-control-label">Emotion to Trigger</label>
          <div className="tm-emotion-chips">
            {EMOTIONS.map((em) => (
              <button
                key={em.value}
                className={`tm-emotion-chip ${emotion === em.value ? 'active' : ''}`}
                onClick={() => setEmotion(em.value)}
              >
                {em.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Idea input */}
      <div style={{ padding: '0 12px 12px' }}>
        <textarea
          className="tm-textarea tm-textarea-premium"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What's your raw idea? Dump everything — key point, rough angle, numbers, story beat…"
          rows={3}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') generate()
          }}
        />
      </div>

      {/* Generate button */}
      <div style={{ padding: '0 12px 12px' }}>
        <button
          className="tm-generate-btn-premium"
          onClick={state === 'results' ? generate : generate}
          disabled={state === 'loading'}
        >
          {state === 'loading' ? (
            <span className="tm-loading-dots">Generating</span>
          ) : state === 'results' ? (
            <><RefreshIcon /> Regenerate Variations</>
          ) : (
            <><SparkleIcon /> Generate Viral Variants</>
          )}
        </button>
      </div>


      {/* States */}
      {state === 'loading' && (
        <div style={{ padding: '0 12px 12px' }}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {state === 'error' && (
        <div style={{ padding: '0 12px 12px' }}>
          <ErrorCard message={error} onRetry={generate} />
        </div>
      )}

      {state === 'results' && variants.length > 0 && (
        <div style={{ padding: '0 12px 12px' }}>
          <VariantCards
            variants={variants}
            selectedIndex={selected}
            onSelect={setSelected}
            onCopy={(text) => {
              const idx = variants.findIndex((v) => v.text === text)
              handleCopy(text, idx)
            }}
            onUse={onInsert}
            useLabel="Insert"
          />
        </div>
      )}
    </div>
  )
}
