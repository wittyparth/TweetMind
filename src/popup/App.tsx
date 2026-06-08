import { useState, useEffect } from 'react'
import { ProfileTab } from './ProfileTab'
import { SettingsTab } from './SettingsTab'
import { GenerationsTab } from './GenerationsTab'
import { AnalyzeTab } from './AnalyzeTab'
import { PersonasTab } from './PersonasTab'
import { AuthPanel } from '../components/AuthPanel'
import {
  checkSessionHealth,
  getCurrentUserEmail,
  getSessionRecheckIntervalMs,
  signOutFromExtension,
  subscribeToAuthChanges,
} from '../lib/auth'
import '../styles/globals.css'

const PersonIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

const GearIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
)

const HistoryIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="1 4 1 10 7 10"/>
    <path d="M3.51 15a9 9 0 1 0 .49-3.26"/>
  </svg>
)

const AnalyzeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
  </svg>
)

const PersonasIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="9" cy="7" r="4"/>
    <path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    <path d="M21 21v-2a4 4 0 0 0-3-3.85"/>
  </svg>
)

type Tab = 'profile' | 'settings' | 'generations' | 'extract' | 'analyze' | 'personas'
type AuthState = 'loading' | 'signed_out' | 'signed_in' | 'misconfigured'

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'profile',     label: 'Profile',     icon: <PersonIcon /> },
  { id: 'generations', label: 'History',     icon: <HistoryIcon /> },
  { id: 'analyze',     label: 'Analyze',     icon: <AnalyzeIcon /> },
  { id: 'personas',    label: 'Personas',    icon: <PersonasIcon /> },
  { id: 'settings',    label: 'Settings',    icon: <GearIcon /> },
]

export function App() {
  const [tab, setTab] = useState<Tab>('profile')
  const [authState, setAuthState] = useState<AuthState>('loading')
  const [authEmail, setAuthEmail] = useState('')
  const [authMessage, setAuthMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    const syncAuth = async () => {
      const health = await checkSessionHealth()
      if (!active) return

      if (health.state === 'authenticated') {
        setAuthState('signed_in')
        setAuthEmail(health.user?.email || '')
        setAuthMessage(health.warning)
        return
      }

      if (health.state === 'misconfigured') {
        setAuthState('misconfigured')
        setAuthEmail('')
        setAuthMessage(health.message)
        return
      }

      setAuthState('signed_out')
      setAuthEmail('')
      setAuthMessage(health.message)
    }

    syncAuth()

    const intervalId = window.setInterval(() => {
      void syncAuth()
    }, getSessionRecheckIntervalMs())

    const unsubscribe = subscribeToAuthChanges(() => {
      void syncAuth()
    })

    return () => {
      active = false
      window.clearInterval(intervalId)
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (authState !== 'signed_in') return

    const handler = (msg: any) => {
      // Whenever analysis is triggered, bring user to the Analyze tab
      if (msg.type === 'INIT_ANALYSIS') {
        setTab('analyze')
      }
    }
    chrome.runtime.onMessage.addListener(handler)
    return () => chrome.runtime.onMessage.removeListener(handler)
  }, [authState])

  const handleSignedIn = async () => {
    const email = await getCurrentUserEmail()
    setAuthState('signed_in')
    setAuthEmail(email || '')
    setAuthMessage(null)
  }

  const handleSignOut = async () => {
    await signOutFromExtension()
    setTab('profile')
    setAuthState('signed_out')
    setAuthEmail('')
    setAuthMessage('You have been signed out.')
  }

  if (authState === 'loading') {
    return (
      <div className="auth-wrap">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <div className="logo-mark" style={{ margin: '0 auto 12px' }}>✦</div>
          <h2 style={{ marginBottom: 8 }}>Checking session...</h2>
          <p style={{ color: 'var(--x-muted)', fontSize: 13 }}>Restoring secure login state.</p>
        </div>
      </div>
    )
  }

  if (authState === 'misconfigured' || authState === 'signed_out') {
    return <AuthPanel statusMessage={authMessage} onSuccess={handleSignedIn} />
  }

  return (
    <div className="sidebar-root">
      {/* Sidebar header */}
      <div className="sidebar-header">
        <div className="logo-mark">✦</div>
        <div>
          <h1 className="sidebar-title">TweetMind</h1>
          <p className="sidebar-subtitle">AI for X</p>
        </div>
        <div className="sidebar-header-badge" title={authEmail || 'Signed in'}>
          {authEmail || 'Signed In'}
        </div>
      </div>

      {/* Tab bar */}
      <div className="tab-bar">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`tab-btn${tab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Active tab content */}
      <div className="sidebar-content">
        {tab === 'profile'     && <ProfileTab />}
        {tab === 'generations' && <GenerationsTab />}
        {tab === 'analyze'     && <AnalyzeTab />}
        {tab === 'personas'    && <PersonasTab />}
        {tab === 'settings'    && <SettingsTab authEmail={authEmail} onSignOut={handleSignOut} />}
      </div>
    </div>
  )
}
