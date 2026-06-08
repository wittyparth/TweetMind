import { useState, useEffect } from 'react'
import {
  getPersonas,
  getActivePersonaId,
  setActivePersonaId,
  COMMUNITY_PERSONAS,
  savePersona,
  deletePersona,
} from '../lib/storage'
import type { Persona } from '../lib/storage'

interface PersonaSelectorProps {
  onPersonaChange?: (persona: Persona | null) => void
  compact?: boolean  // true = just the active chip, false = full chip row
}

const MY_VOICE_ID = '__my_voice__'

export function PersonaSelector({ onPersonaChange, compact = false }: PersonaSelectorProps) {
  const [personas, setPersonas] = useState<Persona[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [communityExpanded, setCommunityExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [stored, activePersonaId] = await Promise.all([getPersonas(), getActivePersonaId()])
      if (cancelled) return
      setPersonas(stored)
      setActiveId(activePersonaId ?? MY_VOICE_ID)
    }
    load()
    return () => { cancelled = true }
  }, [])

  async function handleSelect(id: string) {
    const newId = id === MY_VOICE_ID ? null : id
    await setActivePersonaId(newId)
    setActiveId(id)

    const found = personas.find((p) => p.id === id) ?? null
    onPersonaChange?.(found)
  }

  async function handleAddCommunity(cp: typeof COMMUNITY_PERSONAS[number]) {
    const persona = await savePersona(cp)
    setPersonas((prev) => [...prev, persona])
    setCommunityExpanded(false)
    await handleSelect(persona.id)
  }

  async function handleDelete(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    await deletePersona(id)
    setPersonas((prev) => prev.filter((p) => p.id !== id))
    if (activeId === id) {
      await setActivePersonaId(null)
      setActiveId(MY_VOICE_ID)
      onPersonaChange?.(null)
    }
  }

  const allItems = [
    { id: MY_VOICE_ID, name: 'My Voice', avatarEmoji: '🎯', description: 'Generate in your own analyzed style', isDefault: true },
    ...personas,
  ]

  const activeItem = allItems.find((p) => p.id === (activeId ?? MY_VOICE_ID)) ?? allItems[0]

  if (compact) {
    return (
      <button
        className="persona-chip active"
        title={activeItem.description}
        onClick={() => {}}
        style={{ cursor: 'default' }}
      >
        <span className="persona-chip-emoji">{activeItem.avatarEmoji}</span>
        <span>{activeItem.name}</span>
      </button>
    )
  }

  return (
    <div className="persona-selector">
      <div className="persona-selector-label">
        <span>✦ Persona</span>
        <button
          className="persona-add-btn"
          onClick={() => setCommunityExpanded((p) => !p)}
          title="Browse community personas"
        >
          {communityExpanded ? '✕' : '+ Community'}
        </button>
      </div>

      {/* Community quick-add panel */}
      {communityExpanded && (
        <div className="persona-community-panel animate-fade-in">
          <p className="persona-community-title">Community Personas</p>
          <div className="persona-community-grid">
            {COMMUNITY_PERSONAS.map((cp) => {
              const alreadyAdded = personas.some((p) => p.name === cp.name)
              return (
                <button
                  key={cp.name}
                  className={`persona-community-card${alreadyAdded ? ' added' : ''}`}
                  onClick={() => !alreadyAdded && handleAddCommunity(cp)}
                  disabled={alreadyAdded}
                  title={cp.description}
                >
                  <span className="persona-card-emoji">{cp.avatarEmoji}</span>
                  <div className="persona-card-meta">
                    <span className="persona-card-name">{cp.name}</span>
                    <span className="persona-card-desc">{cp.description}</span>
                  </div>
                  {alreadyAdded && <span className="persona-card-check">✓</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Active persona chip row */}
      <div className="persona-chips">
        {allItems.map((item) => {
          const isActive = (activeId ?? MY_VOICE_ID) === item.id
          const isMyVoice = item.id === MY_VOICE_ID
          return (
            <button
              key={item.id}
              className={`persona-chip${isActive ? ' active' : ''}`}
              onClick={() => handleSelect(item.id)}
              title={'description' in item ? (item as any).description : ''}
            >
              <span className="persona-chip-emoji">{item.avatarEmoji}</span>
              <span>{item.name}</span>
              {!isMyVoice && !isActive && (
                <span
                  className="persona-chip-del"
                  onClick={(e) => handleDelete(item.id, e)}
                  title="Remove persona"
                >
                  ✕
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Hook to get the current active persona and its profile */
export function useActivePersona() {
  const [persona, setPersona] = useState<Persona | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    async function load() {
      const [personas, activeId] = await Promise.all([getPersonas(), getActivePersonaId()])
      const found = personas.find((p) => p.id === activeId) ?? null
      setPersona(found)
      setLoaded(true)
    }
    load()
  }, [])

  return { persona, loaded }
}
