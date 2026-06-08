import { useMemo, useState } from 'react'

import {
  getAuthConfigIssues,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  toFriendlyAuthError,
} from '../lib/auth'

type AuthMode = 'signin' | 'signup'

interface AuthPanelProps {
  statusMessage: string | null
  onSuccess: () => Promise<void> | void
}

export function AuthPanel({ statusMessage, onSuccess }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const configIssues = useMemo(() => getAuthConfigIssues(), [])
  const isConfigured = configIssues.length === 0

  const submitLabel = mode === 'signin' ? 'Sign In' : 'Create Account'

  const handleSubmit = async () => {
    if (!isConfigured) return
    if (!email.trim() || !password.trim()) {
      setError('Email and password are required.')
      return
    }

    setBusy(true)
    setError(null)
    setNote(null)

    const result = mode === 'signin'
      ? await signInWithEmail(email.trim(), password)
      : await signUpWithEmail(email.trim(), password)

    if (result) {
      if (mode === 'signup' && result.toLowerCase().includes('check your email')) {
        setNote(result)
      } else {
        setError(toFriendlyAuthError(result))
      }
      setBusy(false)
      return
    }

    setBusy(false)
    await onSuccess()
  }

  const handleGoogleSignIn = async () => {
    if (!isConfigured) return

    setBusy(true)
    setError(null)
    setNote(null)

    const result = await signInWithGoogle()
    if (result) {
      setError(toFriendlyAuthError(result))
      setBusy(false)
      return
    }

    setBusy(false)
    await onSuccess()
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-header">
          <div className="logo-mark">✦</div>
          <div>
            <h2>Sign in to TweetMind</h2>
            <p>Secure session with Supabase auth</p>
          </div>
        </div>

        {!isConfigured && (
          <div className="auth-alert auth-alert-error" style={{ marginBottom: 12 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Auth configuration is missing</p>
            {configIssues.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        )}

        {statusMessage && (
          <div className="auth-alert auth-alert-muted" style={{ marginBottom: 12 }}>
            {statusMessage}
          </div>
        )}

        <div className="field-group">
          <label className="field-label">Email</label>
          <input
            className="x-input"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={!isConfigured || busy}
          />
        </div>

        <div className="field-group">
          <label className="field-label">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              className="x-input"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder="At least 6 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={!isConfigured || busy}
              style={{ paddingRight: 42 }}
            />
            <button
              className="btn-icon"
              style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
              onClick={() => setShowPassword((value) => !value)}
              disabled={!isConfigured || busy}
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? '🙈' : '👁'}
            </button>
          </div>
        </div>

        {error && <div className="auth-alert auth-alert-error">{error}</div>}
        {note && <div className="auth-alert auth-alert-muted">{note}</div>}

        <button
          className="btn-primary"
          style={{ marginTop: 12 }}
          onClick={handleSubmit}
          disabled={!isConfigured || busy}
        >
          {busy ? 'Please wait...' : submitLabel}
        </button>

        <button
          className="btn-secondary"
          style={{ width: '100%', marginTop: 10 }}
          onClick={handleGoogleSignIn}
          disabled={!isConfigured || busy}
        >
          Continue with Google
        </button>

        <button
          className="btn-ghost"
          style={{ width: '100%', marginTop: 10 }}
          onClick={() => {
            setMode((value) => (value === 'signin' ? 'signup' : 'signin'))
            setError(null)
            setNote(null)
          }}
          disabled={busy}
        >
          {mode === 'signin' ? 'Need an account? Sign Up' : 'Already registered? Sign In'}
        </button>
      </div>
    </div>
  )
}