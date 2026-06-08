import { useState, useEffect, useMemo } from 'react'
import {
  getPersonas as getLocalPersonas,
  savePersona as saveLocalPersona,
  deletePersona as deleteLocalPersona,
  getActivePersonaId,
  setActivePersonaId,
  COMMUNITY_PERSONAS,
  getVoiceProfile,
} from '../lib/storage'
import type { Persona } from '../lib/storage'
import {
  isBackendConfigured,
  getPersonasFromBackend,
  savePersonaToBackend,
  deletePersonaInBackend,
} from '../lib/api'

const SOURCE_LABELS: Record<Persona['sourceType'], string> = {
  extracted: 'Extracted',
  manual:    'Manual',
  community: 'Community',
}

const SOURCE_COLORS: Record<Persona['sourceType'], string> = {
  extracted: '#1d9bf0',
  manual:    '#00ba7c',
  community: '#7856ff',
}

// All unique tags across community personas for filter pills
const ALL_COMMUNITY_TAGS = Array.from(
  new Set(COMMUNITY_PERSONAS.flatMap((cp) => cp.tags))
).sort()

export function PersonasTab() {
  const [personas, setPersonas]                     = useState<Persona[]>([])
  const [activeId, setActiveId]                     = useState<string | null>(null)
  const [loading, setLoading]                       = useState(true)
  const [communityOpen, setCommunityOpen]           = useState(false)
  const [searchQuery, setSearchQuery]               = useState('')
  const [activeTagFilter, setActiveTagFilter]       = useState<string | null>(null)
  const [creatingFromProfile, setCreatingFromProfile] = useState(false)
  const [newPersonaName, setNewPersonaName]         = useState('')
  const [newPersonaEmoji, setNewPersonaEmoji]       = useState('🎭')
  const [newPersonaDesc, setNewPersonaDesc]         = useState('')

  useEffect(() => {
    async function load() {
      try {
        let ps: Persona[] = []
        if (isBackendConfigured()) {
          try {
            ps = await getPersonasFromBackend()
          } catch (err) {
            console.warn('Failed to load DB personas, falling back to local', err)
            ps = await getLocalPersonas()
          }
        } else {
          ps = await getLocalPersonas()
        }
        const active = await getActivePersonaId()
        // If active persona no longer exists in DB/local, reset it
        if (active && !ps.some(p => p.id === active)) {
          await setActivePersonaId(null)
          setActiveId(null)
        } else {
          setActiveId(active)
        }
        setPersonas(ps)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  async function handleSetActive(id: string | null) {
    await setActivePersonaId(id)
    setActiveId(id)
  }

  async function handleDelete(id: string) {
    if (!confirm('Remove this persona?')) return
    
    // Optimistic UI update
    setPersonas((prev) => prev.filter((p) => p.id !== id))
    if (activeId === id) await handleSetActive(null)
    
    try {
      if (isBackendConfigured()) {
        await deletePersonaInBackend(id)
      } else {
        await deleteLocalPersona(id)
      }
    } catch (err) {
      alert('Failed to delete persona')
      // reload to repair state
    }
  }

  async function handleAddCommunity(cp: typeof COMMUNITY_PERSONAS[number]) {
    try {
      let persona: Persona
      if (isBackendConfigured()) {
        persona = await savePersonaToBackend(cp as Persona)
      } else {
        persona = await saveLocalPersona(cp)
      }
      setPersonas((prev) => [persona, ...prev])
    } catch (err) {
      alert('Failed to add persona')
    }
  }

  async function handleCreateFromProfile() {
    if (!newPersonaName.trim()) return
    setCreatingFromProfile(true)
    try {
      const profile = await getVoiceProfile()
      if (!profile) {
        alert('No voice profile found. Analyze your profile first in the Analyze tab.')
        return
      }
      const newPersonaData: Omit<Persona, 'id' | 'createdAt'> = {
        name: newPersonaName.trim(),
        description: newPersonaDesc.trim() || `Extracted from analyzed profile`,
        avatarEmoji: newPersonaEmoji || '🎭',
        sourceType: 'extracted',
        profile,
        isDefault: false,
        tags: profile.topics.slice(0, 3),
      }
      
      let persona: Persona
      if (isBackendConfigured()) {
        persona = await savePersonaToBackend(newPersonaData as Persona)
      } else {
        persona = await saveLocalPersona(newPersonaData)
      }
      
      setPersonas((prev) => [persona, ...prev])
      setNewPersonaName('')
      setNewPersonaDesc('')
      setNewPersonaEmoji('🎭')
    } finally {
      setCreatingFromProfile(false)
    }
  }

  // Filtered community personas
  const filteredCommunity = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return COMMUNITY_PERSONAS.filter((cp) => {
      const matchesSearch =
        !q ||
        cp.name.toLowerCase().includes(q) ||
        cp.description.toLowerCase().includes(q) ||
        cp.tags.some((t) => t.toLowerCase().includes(q))
      const matchesTag = !activeTagFilter || cp.tags.includes(activeTagFilter)
      return matchesSearch && matchesTag
    })
  }, [searchQuery, activeTagFilter])

  if (loading) {
    return (
      <div className="tab-content">
        <div className="skeleton" style={{ height: 60, borderRadius: 12, marginBottom: 12 }} />
        <div className="skeleton" style={{ height: 60, borderRadius: 12 }} />
      </div>
    )
  }

  return (
    <div className="tab-content">
      {/* Header */}
      <div className="personas-header">
        <div className="personas-header-left">
          <h2 className="personas-title">Persona Studio</h2>
          <p className="personas-subtitle">
            Switch writing voices. Generate tweets as different personas to find what resonates.
          </p>
        </div>
      </div>

      {/* Active indicator */}
      <div className="personas-active-row">
        <span className="personas-active-label">Active:</span>
        <span className="personas-active-value">
          {activeId
            ? (personas.find((p) => p.id === activeId)
                ? `${personas.find((p) => p.id === activeId)!.avatarEmoji} ${personas.find((p) => p.id === activeId)!.name}`
                : 'Unknown')
            : '🎯 My Voice (default)'}
        </span>
        {activeId && (
          <button
            className="personas-reset-btn"
            onClick={() => handleSetActive(null)}
            title="Switch back to your own voice"
          >
            Reset
          </button>
        )}
      </div>

      {/* My personas list */}
      {personas.length > 0 && (
        <div className="personas-section">
          <p className="section-title">My Personas ({personas.length})</p>
          <div className="personas-list">
            {personas.map((p) => {
              const isActive = p.id === activeId
              return (
                <div key={p.id} className={`persona-card${isActive ? ' active' : ''}`}>
                  <div className="persona-card-left">
                    <span className="persona-card-big-emoji">{p.avatarEmoji}</span>
                    <div className="persona-card-info">
                      <div className="persona-card-top">
                        <span className="persona-card-title">{p.name}</span>
                        <span className="persona-source-badge" style={{ color: SOURCE_COLORS[p.sourceType] }}>
                          {SOURCE_LABELS[p.sourceType]}
                        </span>
                      </div>
                      <p className="persona-card-description">{p.description}</p>
                      {p.tags.length > 0 && (
                        <div className="persona-tags">
                          {p.tags.slice(0, 4).map((tag) => (
                            <span key={tag} className="persona-tag">#{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="persona-card-actions">
                    {isActive ? (
                      <span className="persona-active-badge">✓ Active</span>
                    ) : (
                      <button
                        className="btn-ghost"
                        style={{ padding: '6px 14px', fontSize: 13 }}
                        onClick={() => handleSetActive(p.id)}
                      >
                        Use
                      </button>
                    )}
                    <button
                      className="btn-icon"
                      style={{ color: 'var(--x-red)' }}
                      onClick={() => handleDelete(p.id)}
                      title="Delete persona"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Save current profile as persona */}
      <div className="personas-section">
        <p className="section-title">Save Current Profile as Persona</p>
        <div className="persona-create-form">
          <div className="persona-create-row">
            <input
              className="x-input persona-emoji-input"
              value={newPersonaEmoji}
              onChange={(e) => setNewPersonaEmoji(e.target.value)}
              maxLength={4}
              placeholder="🎭"
              title="Emoji"
            />
            <input
              className="x-input"
              style={{ flex: 1 }}
              placeholder="Persona name (e.g. 'My Engineering Voice')"
              value={newPersonaName}
              onChange={(e) => setNewPersonaName(e.target.value)}
            />
          </div>
          <input
            className="x-input"
            placeholder="Short description (optional)"
            value={newPersonaDesc}
            onChange={(e) => setNewPersonaDesc(e.target.value)}
          />
          <button
            className="btn-primary"
            onClick={handleCreateFromProfile}
            disabled={creatingFromProfile || !newPersonaName.trim()}
          >
            {creatingFromProfile ? '⏳ Saving…' : '✦ Save as Persona'}
          </button>
        </div>
      </div>

      {/* Community Persona Browser */}
      <div className="personas-section">
        <div className="personas-section-header">
          <p className="section-title" style={{ margin: 0 }}>
            Community Personas
            <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--x-muted)', fontWeight: 400 }}>
              ({COMMUNITY_PERSONAS.length})
            </span>
          </p>
          <button
            className="personas-toggle-btn"
            onClick={() => setCommunityOpen((o) => !o)}
          >
            {communityOpen ? 'Collapse ▲' : 'Browse ▼'}
          </button>
        </div>

        {communityOpen && (
          <div className="animate-fade-in" style={{ marginTop: 12 }}>
            {/* Search bar */}
            <div style={{ position: 'relative', marginBottom: 10 }}>
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--x-muted)' }}
              >
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                className="x-input"
                style={{ paddingLeft: 32, paddingRight: searchQuery ? 32 : undefined }}
                placeholder="Search personas…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: 'var(--x-muted)', fontSize: 14, padding: '2px 4px',
                  }}
                >✕</button>
              )}
            </div>

            {/* Tag filter pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              <button
                className={`filter-chip${!activeTagFilter ? ' active' : ''}`}
                onClick={() => setActiveTagFilter(null)}
                style={{ fontSize: 11 }}
              >
                All
              </button>
              {ALL_COMMUNITY_TAGS.map((tag) => (
                <button
                  key={tag}
                  className={`filter-chip${activeTagFilter === tag ? ' active' : ''}`}
                  onClick={() => setActiveTagFilter(activeTagFilter === tag ? null : tag)}
                  style={{ fontSize: 11 }}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* Results */}
            {filteredCommunity.length === 0 ? (
              <p style={{ color: 'var(--x-muted)', fontSize: 13, textAlign: 'center', padding: '12px 0' }}>
                No personas match your search.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredCommunity.map((cp) => {
                  const alreadyAdded = personas.some((p) => p.name === cp.name)
                  return (
                    <div key={cp.name} className="community-persona-item" style={{ alignItems: 'flex-start' }}>
                      <span className="community-persona-emoji" style={{ fontSize: 28, flexShrink: 0 }}>
                        {cp.avatarEmoji}
                      </span>
                      <div className="community-persona-meta" style={{ flex: 1, minWidth: 0 }}>
                        <span className="community-persona-name">{cp.name}</span>
                        <p className="community-persona-desc">{cp.description}</p>
                        <div className="persona-tags">
                          {cp.tags.map((t) => (
                            <button
                              key={t}
                              className={`persona-tag${activeTagFilter === t ? ' active-tag' : ''}`}
                              onClick={() => setActiveTagFilter(activeTagFilter === t ? null : t)}
                              style={{ cursor: 'pointer', border: 'none', background: 'none', padding: 0 }}
                            >
                              #{t}
                            </button>
                          ))}
                        </div>
                      </div>
                      <button
                        className={alreadyAdded ? 'btn-secondary' : 'btn-ghost'}
                        style={{ padding: '6px 14px', fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0, width: 'auto' }}
                        disabled={alreadyAdded}
                        onClick={() => handleAddCommunity(cp)}
                      >
                        {alreadyAdded ? '✓ Added' : '+ Add'}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
