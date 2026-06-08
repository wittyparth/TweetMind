import { useEffect, useMemo, useState } from 'react'
import {
  deleteProviderKeyFromBackend,
  isBackendConfigured,
  listProviderKeysFromBackend,
  storeProviderKeyInBackend,
  toUserFriendlyApiError,
  type ProviderKeyStatus,
} from '../lib/api'
import { MODELS } from '../lib/llm'
import type { ModelInfo } from '../lib/llm'
import { getSettings, saveSettings } from '../lib/storage'
import type { Settings } from '../lib/storage'

interface SettingsTabProps {
  authEmail: string
  onSignOut: () => Promise<void> | void
}

type Provider = Settings['provider']

const PROVIDER_LIST: { value: Provider; label: string }[] = [
  { value: 'anthropic', label: 'Claude (Anthropic)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'gemini', label: 'Gemini (Google)' },
  { value: 'groq', label: 'Groq' },
  { value: 'openrouter', label: 'OpenRouter' },
]

const PROVIDER_LABELS: Record<Provider, string> = Object.fromEntries(
  PROVIDER_LIST.map((provider) => [provider.value, provider.label])
) as Record<Provider, string>

const EyeIcon = ({ show }: { show: boolean }) =>
  show ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )

export function SettingsTab({ authEmail, onSignOut }: SettingsTabProps) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [keyProvider, setKeyProvider] = useState<Provider>('anthropic')
  const [showKey, setShowKey] = useState(false)
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [saved, setSaved] = useState(false)
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null)
  const [keyMsg, setKeyMsg] = useState<string | null>(null)
  const [keyError, setKeyError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [keyBusy, setKeyBusy] = useState(false)
  const [loadingKeyStatuses, setLoadingKeyStatuses] = useState(false)
  const [keyStatuses, setKeyStatuses] = useState<ProviderKeyStatus[]>([])

  const backendEnabled = isBackendConfigured()

  const loadKeyStatuses = async () => {
    if (!backendEnabled) {
      setKeyStatuses([])
      return
    }

    setLoadingKeyStatuses(true)
    try {
      const keys = await listProviderKeysFromBackend()
      setKeyStatuses(keys)
      setKeyError(null)
    } catch (error) {
      setKeyError(toUserFriendlyApiError(error))
    } finally {
      setLoadingKeyStatuses(false)
    }
  }

  useEffect(() => {
    getSettings().then((loaded) => {
      setSettings({ ...loaded, apiKey: '' })
      setKeyProvider(loaded.provider)
    })
    void loadKeyStatuses()
  }, [])

  const selectedProviderKey = useMemo(() => {
    return keyStatuses.find((key) => key.provider === keyProvider && key.is_active) || null
  }, [keyProvider, keyStatuses])

  const activeKeys = useMemo(
    () => keyStatuses.filter((key) => key.is_active),
    [keyStatuses]
  )

  const generationProviderHasKey = useMemo(() => {
    if (!settings) return false
    return keyStatuses.some((key) => key.provider === settings.provider && key.is_active)
  }, [settings, keyStatuses])

  if (!settings) return <div className="tab-content" />

  const handleSave = async () => {
    await saveSettings({ ...settings, apiKey: '' })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const handleStoreKey = async () => {
    if (!apiKeyDraft.trim()) {
      setKeyError('Paste an API key before storing it.')
      return
    }

    setKeyBusy(true)
    setKeyError(null)
    setKeyMsg(null)

    try {
      const savedKey = await storeProviderKeyInBackend(keyProvider, apiKeyDraft)
      setApiKeyDraft('')
      setShowKey(false)
      setKeyMsg(`Stored ${PROVIDER_LABELS[savedKey.provider]} key ending in ${savedKey.key_last4}.`)
      await loadKeyStatuses()
    } catch (error) {
      setKeyError(toUserFriendlyApiError(error))
    } finally {
      setKeyBusy(false)
    }
  }

  const handleRevokeKey = async () => {
    setKeyBusy(true)
    setKeyError(null)
    setKeyMsg(null)

    try {
      const deleted = await deleteProviderKeyFromBackend(keyProvider)
      setKeyMsg(
        deleted
          ? `Revoked ${PROVIDER_LABELS[keyProvider]} key.`
          : `No stored ${PROVIDER_LABELS[keyProvider]} key found.`
      )
      await loadKeyStatuses()
    } catch (error) {
      setKeyError(toUserFriendlyApiError(error))
    } finally {
      setKeyBusy(false)
    }
  }

  const handleRefreshProfile = () => {
    if (!settings.xUsername.trim()) {
      setRefreshMsg('Add your X username first.')
      return
    }

    const username = settings.xUsername.replace('@', '').trim()
    chrome.runtime.sendMessage({
      type: 'INIT_ANALYSIS',
      payload: { username, analysisTweetCount: settings.analysisTweetCount },
    })
    setRefreshMsg('Analyze tab is pre-filled. Click Start Deep Analysis to run.')
  }

  const switchGenerationProvider = async (provider: Provider) => {
    if (!settings) return

    const nextModels = MODELS[provider]?.models || []
    const keepModel = nextModels.some((m) => m.id === settings.model)
    const nextSettings: Settings = {
      ...settings,
      provider,
      model: keepModel ? settings.model : nextModels[0]?.id || '',
    }

    setSettings(nextSettings)
    await saveSettings({ provider: nextSettings.provider, model: nextSettings.model, apiKey: '' })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    setKeyMsg(`Now using ${PROVIDER_LABELS[provider]} for generation.`)
    setKeyError(null)
  }

  const modelList: ModelInfo[] = MODELS[settings.provider]?.models || []

  return (
    <div className="tab-content">
      <div className="x-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <div>
            <p style={{ fontSize: 12, color: 'var(--x-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Account
            </p>
            <p style={{ fontSize: 14, color: 'var(--x-text)', fontWeight: 600, marginTop: 2 }}>
              {authEmail || 'Signed In'}
            </p>
          </div>
          <button
            className="btn-ghost"
            style={{ fontSize: 12, padding: '6px 12px' }}
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true)
              await onSignOut()
              setSigningOut(false)
            }}
          >
            {signingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </div>

      <div className="field-group">
        <label className="field-label">AI Provider</label>
        <select
          className="x-select"
          value={settings.provider}
          onChange={(event) =>
            setSettings((current) =>
              current
                ? {
                    ...current,
                    provider: event.target.value as Provider,
                    model: MODELS[event.target.value as Provider]?.models[0]?.id || '',
                  }
                : current
            )
          }
        >
          {PROVIDER_LIST.map((provider) => (
            <option key={provider.value} value={provider.value}>
              {provider.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field-group">
        <label className="field-label">Model</label>
        <select
          className="x-select"
          value={settings.model}
          onChange={(event) =>
            setSettings((current) => (current ? { ...current, model: event.target.value } : current))
          }
        >
          {modelList.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        {(() => {
          const info = modelList.find((m) => m.id === settings.model)
          if (!info) return null
          const tierColors: Record<string, string> = {
            flagship: '#7856ff', fast: '#1d9bf0', efficient: '#00ba7c', reasoning: '#f4821e',
          }
          return (
            <p style={{ fontSize: 11, color: tierColors[info.tier] || 'var(--x-muted)', marginTop: 4 }}>
              {info.tier === 'flagship' && '🏆 Flagship'}
              {info.tier === 'fast' && '⚡ Fast'}
              {info.tier === 'efficient' && '💚 Cost-efficient'}
              {info.tier === 'reasoning' && '🧠 Reasoning'}
            </p>
          )
        })()}
      </div>

      {!generationProviderHasKey && (
        <div className="x-card" style={{ marginBottom: 16, borderColor: 'rgba(244, 33, 46, 0.45)' }}>
          <p style={{ fontSize: 12, color: '#ffb4bb', lineHeight: 1.4 }}>
            Current generation provider ({PROVIDER_LABELS[settings.provider]}) has no saved key.
            Store a key below or switch to a provider with an active key.
          </p>
        </div>
      )}

      <div className="field-group">
        <label className="field-label">Provider API Key (Secure Vault)</label>

        <div style={{ marginBottom: 8 }}>
          <label className="field-label" style={{ marginBottom: 4 }}>Manage Key For</label>
          <select
            className="x-select"
            value={keyProvider}
            onChange={(event) => {
              const nextProvider = event.target.value as Provider
              setKeyProvider(nextProvider)
              setKeyError(null)
              setKeyMsg(null)
            }}
          >
            {PROVIDER_LIST.map((provider) => (
              <option key={provider.value} value={provider.value}>
                {provider.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ position: 'relative' }}>
          <input
            className="x-input"
            type={showKey ? 'text' : 'password'}
            placeholder={`Paste ${PROVIDER_LABELS[keyProvider]} key to store in backend vault`}
            value={apiKeyDraft}
            onChange={(event) => setApiKeyDraft(event.target.value)}
            style={{ paddingRight: 40 }}
            disabled={!backendEnabled || keyBusy}
          />
          <button
            className="btn-icon"
            style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
            onClick={() => setShowKey(!showKey)}
            title={showKey ? 'Hide key' : 'Show key'}
            disabled={!backendEnabled || keyBusy}
          >
            <EyeIcon show={showKey} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button
            className="btn-ghost"
            style={{ flex: 1 }}
            onClick={handleStoreKey}
            disabled={!backendEnabled || keyBusy || !apiKeyDraft.trim()}
          >
            {keyBusy ? 'Working...' : selectedProviderKey ? 'Replace Stored Key' : 'Store Key Securely'}
          </button>

          <button
            className="btn-danger"
            style={{ flex: 1 }}
            onClick={handleRevokeKey}
            disabled={!backendEnabled || keyBusy || !selectedProviderKey}
          >
            Revoke Stored Key
          </button>
        </div>

        {!backendEnabled && (
          <p style={{ fontSize: 11, color: 'var(--x-muted)', marginTop: 6 }}>
            Set VITE_API_BASE_URL to enable secure server-side key storage.
          </p>
        )}

        {loadingKeyStatuses && (
          <p style={{ fontSize: 11, color: 'var(--x-muted)', marginTop: 6 }}>Loading vault status...</p>
        )}

        {selectedProviderKey && (
          <p style={{ fontSize: 11, color: 'var(--x-muted)', marginTop: 6 }}>
            Stored key for {PROVIDER_LABELS[selectedProviderKey.provider]} ends in {selectedProviderKey.key_last4}.
          </p>
        )}

        <div style={{ marginTop: 10 }}>
          <p style={{ fontSize: 11, color: 'var(--x-muted)', marginBottom: 6 }}>Saved Keys</p>
          {activeKeys.length === 0 ? (
            <p style={{ fontSize: 11, color: 'var(--x-muted)' }}>No saved provider keys yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {activeKeys.map((key) => {
                const isCurrentGenerationProvider = settings.provider === key.provider
                return (
                  <div
                    key={key.provider}
                    className="x-card"
                    style={{
                      padding: '8px 10px',
                      borderColor: isCurrentGenerationProvider ? 'rgba(29, 155, 240, 0.6)' : 'var(--x-border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <p style={{ fontSize: 12, color: 'var(--x-text)', fontWeight: 600 }}>
                          {PROVIDER_LABELS[key.provider]}
                        </p>
                        <p style={{ fontSize: 11, color: 'var(--x-muted)' }}>
                          Key ending in {key.key_last4}
                        </p>
                      </div>
                      <button
                        className="btn-ghost"
                        style={{ fontSize: 11, padding: '4px 10px' }}
                        disabled={isCurrentGenerationProvider}
                        onClick={() => {
                          void switchGenerationProvider(key.provider)
                        }}
                      >
                        {isCurrentGenerationProvider ? 'In Use' : 'Use for Generation'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {keyMsg && <p style={{ fontSize: 11, color: 'var(--x-green)', marginTop: 6 }}>{keyMsg}</p>}
        {keyError && <p style={{ fontSize: 11, color: 'var(--x-red)', marginTop: 6 }}>{keyError}</p>}
      </div>

      <div className="field-group">
        <label className="field-label">Your X Username</label>
        <input
          className="x-input"
          type="text"
          placeholder="e.g. yourhandle"
          value={settings.xUsername.replace('@', '')}
          onChange={(event) =>
            setSettings((current) =>
              current ? { ...current, xUsername: event.target.value.replace('@', '') } : current
            )
          }
        />
      </div>

      <div className="field-group">
        <label className="field-label">Tweets sent to AI for style analysis</label>
        <input
          className="x-input"
          type="number"
          min={15}
          max={200}
          step={5}
          value={settings.analysisTweetCount}
          onChange={(event) =>
            setSettings((current) =>
              current
                ? {
                    ...current,
                    analysisTweetCount: Math.max(15, Math.min(200, Number(event.target.value) || 50)),
                  }
                : current
            )
          }
        />
      </div>

      <div className="settings-row">
        <div>
          <div className="settings-row-label">Theme</div>
          <div className="settings-row-sub">Follows X's current theme by default</div>
        </div>
        <select
          className="x-select"
          style={{ width: 'auto', padding: '6px 28px 6px 10px' }}
          value={settings.theme}
          onChange={(event) =>
            setSettings((current) =>
              current ? { ...current, theme: event.target.value as Settings['theme'] } : current
            )
          }
        >
          <option value="system">System</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </div>

      <div style={{ marginTop: 20 }}>
        <button className="btn-primary" style={{ width: '100%' }} onClick={handleSave}>
          {saved ? '✓ Saved!' : 'Save Settings'}
        </button>
      </div>

      <div style={{ marginTop: 10 }}>
        <button className="btn-ghost" style={{ width: '100%' }} onClick={handleRefreshProfile}>
          Refresh Voice Profile Now
        </button>
        {refreshMsg && <p style={{ fontSize: 11, color: 'var(--x-muted)', marginTop: 6 }}>{refreshMsg}</p>}
      </div>

      <div className="x-card" style={{ marginTop: 16 }}>
        <p style={{ fontSize: 12, color: 'var(--x-muted)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--x-text)' }}>Free plan:</strong> 20 AI generations/day
          <br />
          <strong style={{ color: 'var(--x-text)' }}>Pro plan:</strong> Unlimited + priority speed
          <br />
          <br />
          API keys are encrypted and stored server-side per authenticated account.
        </p>
      </div>
    </div>
  )
}
