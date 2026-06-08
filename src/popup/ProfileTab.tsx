import { useState, useEffect } from 'react'
import { getVoiceProfile, saveVoiceProfile, getSettings } from '../lib/storage'
import type { VoiceProfile } from '../lib/storage'

const DEFAULT_PROFILE: VoiceProfile = {
  name: '',
  bio: '',
  pinned_tweet: '',
  structure: {
    avg_words_per_tweet: 0, line_breaks: 'frequent', punctuation: 'minimal', tweet_endings: 'statement',
    hook_patterns: [], verbatim_hooks: [], sentence_style: '', paragraph_structure: '', closing_move: '', rhetorical_device: '',
  },
  topics: [],
  vocabulary: {
    signature_phrases: [], preferred_lingo: [], avoided_words: [],
    actual_recurring_phrases: [], sentence_starters: [], power_words: [], filler_avoidance: [], vocabulary_register: '',
  },
  confidence: { hedges_or_bold: 'bold', contrarian: false, shares_failures: false },
  engagement_type: 'replies',
  personality: {
    persona_archetype: '', core_beliefs: [], expressed_frustrations: [],
    emotional_posture: '', celebration_style: '', content_philosophy: '', audience_intent: '', implicit_niche: '',
  },
  current_build: '',
  current_learning: '',
  opinions: [],
  blocklist: [],
  style_references: [],
  goal: '',
}


const BuildIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
  </svg>
)

const TargetIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
  </svg>
)

const ListIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/>
    <line x1="8" y1="18" x2="21" y2="18"/>
    <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/>
    <line x1="3" y1="18" x2="3.01" y2="18"/>
  </svg>
)

const BookIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
)

const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

const BanIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
  </svg>
)

export function ProfileTab() {
  const [profile, setProfile] = useState<VoiceProfile>(DEFAULT_PROFILE)
  const [saved, setSaved] = useState(false)
  const [hasProfile, setHasProfile] = useState(false)
  const [profileUpdatedAt, setProfileUpdatedAt] = useState(0)

  useEffect(() => {
    Promise.all([getVoiceProfile(), getSettings()]).then(([p, s]) => {
      if (p) {
        setProfile(p)
        setHasProfile(true)
      }
      setProfileUpdatedAt(s.profileLastUpdatedAt)
    })
  }, [])

  const handleSave = async () => {
    await saveVoiceProfile(profile)
    const settings = await getSettings()
    setProfileUpdatedAt(settings.profileLastUpdatedAt)
    setSaved(true)
    setHasProfile(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const Field = ({
    icon,
    label,
    value,
    onChange,
    placeholder,
    multiline,
  }: {
    icon: React.ReactNode
    label: string
    value: string
    onChange: (v: string) => void
    placeholder: string
    multiline?: boolean
  }) => (
    <div className="profile-row">
      <div className="profile-row-icon">{icon}</div>
      <div className="profile-row-body">
        <div className="profile-row-label">{label}</div>
        {multiline ? (
          <textarea
            className="x-textarea"
            placeholder={placeholder}
            value={value}
            onChange={e => onChange(e.target.value)}
            rows={2}
            style={{ marginTop: 4 }}
          />
        ) : (
          <input
            className="x-input"
            type="text"
            placeholder={placeholder}
            value={value}
            onChange={e => onChange(e.target.value)}
            style={{ marginTop: 4 }}
          />
        )}
      </div>
    </div>
  )

  return (
    <div className="tab-content">
      {/* Voice profile extracted indicator */}
      {hasProfile && profileUpdatedAt > 0 ? (
        <div className="x-card" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 8, height: 8, borderRadius: '50%', background: 'var(--x-green)', flexShrink: 0
          }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--x-text)' }}>Voice profile active</div>
            <div style={{ fontSize: 11, color: 'var(--x-muted)' }}>
              Updated {new Date(profileUpdatedAt).toLocaleDateString()}
            </div>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            {profile.topics.slice(0, 3).map(t => (
              <span key={t} className="tag">{t}</span>
            ))}
          </div>
        </div>
      ) : (
        <div className="x-card" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--x-muted)', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--x-text)' }}>No profile yet</div>
            <div style={{ fontSize: 11, color: 'var(--x-muted)' }}>Fill in your details below to personalise AI output</div>
          </div>
        </div>
      )}

      {/* 6 manual fields */}
      <Field
        icon={<BuildIcon />}
        label="What are you currently building?"
        value={profile.current_build}
        onChange={v => setProfile(p => ({ ...p, current_build: v }))}
        placeholder="e.g. A SaaS for dev teams, an AI writing tool…"
      />
      <Field
        icon={<BookIcon />}
        label="What are you currently learning?"
        value={profile.current_learning}
        onChange={v => setProfile(p => ({ ...p, current_learning: v }))}
        placeholder="e.g. Rust, distributed systems, prompt engineering…"
      />
      <Field
        icon={<ListIcon />}
        label="Your strongest opinions on tech/AI/building (3-5 bullets)"
        value={profile.opinions.join('\n')}
        onChange={v => setProfile(p => ({ ...p, opinions: v.split('\n').filter(Boolean) }))}
        placeholder="e.g. Most SaaS dies from over-engineering&#10;Shipping beats perfecting"
        multiline
      />
      <Field
        icon={<BanIcon />}
        label="Topics you never want to post about"
        value={profile.blocklist.join(', ')}
        onChange={v => setProfile(p => ({ ...p, blocklist: v.split(',').map(s => s.trim()).filter(Boolean) }))}
        placeholder="e.g. politics, crypto, self-help"
      />
      <Field
        icon={<UserIcon />}
        label="Accounts whose style you admire"
        value={profile.style_references.join(', ')}
        onChange={v => setProfile(p => ({ ...p, style_references: v.split(',').map(s => s.trim()).filter(Boolean) }))}
        placeholder="e.g. @naval, @levelsio, @paulg"
      />
      <Field
        icon={<TargetIcon />}
        label="Your goal on X"
        value={profile.goal}
        onChange={v => setProfile(p => ({ ...p, goal: v }))}
        placeholder="e.g. grow audience, find clients, build in public"
      />

      {/* Save */}
      <div style={{ marginTop: 20, paddingBottom: 8 }}>
        <button
          className="btn-primary"
          style={{ width: '100%' }}
          onClick={handleSave}
        >
          {saved ? '✓ Profile Saved!' : 'Save Profile'}
        </button>
      </div>
    </div>
  )
}
