import { useState } from 'react'
import { isBackendConfigured, storeProviderKeyInBackend } from '../lib/api'
import { saveSettings, getSettings } from '../lib/storage'
import { MODELS } from '../lib/llm'
import type { Settings } from '../lib/storage'

type Step = 1 | 2 | 3

type Provider = Settings['provider']

const PROVIDERS: { value: Provider; label: string; desc: string; color: string }[] = [
  { value: 'anthropic',  label: 'Claude',      desc: 'Best quality, by Anthropic', color: '#cc785c' },
  { value: 'openai',     label: 'OpenAI',      desc: 'GPT-4o and family',          color: '#10a37f' },
  { value: 'gemini',     label: 'Gemini',      desc: 'Google\'s latest models',    color: '#4285f4' },
  { value: 'groq',       label: 'Groq',        desc: 'Blazing fast inference',     color: '#f55036' },
  { value: 'openrouter', label: 'OpenRouter',  desc: 'Access any model',           color: '#7856ff' },
]

const KEY_LINKS: Record<Provider, string> = {
  anthropic:  'https://console.anthropic.com/settings/keys',
  openai:     'https://platform.openai.com/api-keys',
  gemini:     'https://aistudio.google.com/apikey',
  groq:       'https://console.groq.com/keys',
  openrouter: 'https://openrouter.ai/keys',
}

export function Onboarding() {
  const [step, setStep]         = useState<Step>(1)
  const [provider, setProvider] = useState<Provider>('anthropic')
  const [model, setModel]       = useState(MODELS.anthropic.models[0].id)
  const [apiKey, setApiKey]     = useState('')
  const [xUsername, setXUsername] = useState('')
  const [showKey, setShowKey]   = useState(false)
  const [saving, setSaving]     = useState(false)

  const handleProviderSelect = (p: Provider) => {
    setProvider(p)
    setModel(MODELS[p].models[0].id)
  }

  const handleFinish = async () => {
    setSaving(true)
    const current = await getSettings()

    if (apiKey.trim() && isBackendConfigured()) {
      try {
        await storeProviderKeyInBackend(provider, apiKey.trim())
      } catch (error) {
        console.warn('[TweetMind] Could not store provider key during onboarding.', error)
      }
    }

    await saveSettings({
      ...current,
      provider,
      model,
      apiKey: '',
      xUsername: xUsername.replace('@', '').trim(),
      pendingInitialAnalysis: false,
    })
    // Signal to background that setup is done
    window.close()
  }

  return (
    <div className="onboarding-wrap">
      <div className="onboarding-card">
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <div className="logo-mark" style={{ width: 36, height: 36, fontSize: 18 }}>✦</div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5 }}>TweetMind</div>
            <div style={{ fontSize: 13, color: 'var(--x-muted)' }}>Setup — takes 30 seconds</div>
          </div>
        </div>

        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 28 }}>
          {[1,2,3].map(s => (
            <div
              key={s}
              style={{
                flex: 1,
                height: 3,
                borderRadius: 2,
                background: s <= step ? 'var(--x-blue)' : 'var(--x-border)',
                transition: 'background 0.3s',
              }}
            />
          ))}
        </div>

        {/* Step 1 — Pick provider */}
        {step === 1 && (
          <div className="animate-slide-up">
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
              Choose your AI provider
            </h2>
            <p style={{ fontSize: 13, color: 'var(--x-muted)', marginBottom: 20 }}>
              Your API key is encrypted and stored in your secure backend vault.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {PROVIDERS.map(p => (
                <button
                  key={p.value}
                  onClick={() => handleProviderSelect(p.value)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    background: provider === p.value ? 'rgba(29,155,240,0.08)' : 'var(--x-bg3)',
                    border: `1px solid ${provider === p.value ? 'var(--x-blue)' : 'var(--x-border)'}`,
                    borderRadius: 10,
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    textAlign: 'left',
                  }}
                >
                  <div style={{
                    width: 32, height: 32, borderRadius: 8,
                    background: p.color, display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: 14, fontWeight: 800, color: '#fff',
                    flexShrink: 0,
                  }}>
                    {p.label[0]}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--x-text)' }}>{p.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--x-muted)' }}>{p.desc}</div>
                  </div>
                  {provider === p.value && (
                    <div style={{ marginLeft: 'auto', color: 'var(--x-blue)' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                    </div>
                  )}
                </button>
              ))}
            </div>
            <button
              className="btn-primary"
              style={{ width: '100%', marginTop: 20 }}
              onClick={() => setStep(2)}
            >
              Continue →
            </button>
          </div>
        )}

        {/* Step 2 — Pick model + paste key */}
        {step === 2 && (
          <div className="animate-slide-up">
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
              Add your API key
            </h2>
            <p style={{ fontSize: 13, color: 'var(--x-muted)', marginBottom: 20 }}>
              Get your key from{' '}
              <a href={KEY_LINKS[provider]} target="_blank" rel="noreferrer"
                style={{ color: 'var(--x-blue)', textDecoration: 'none' }}>
                {KEY_LINKS[provider].replace('https://', '').split('/')[0]}
              </a>. We will store it securely in your backend vault.
            </p>

            <div className="field-group">
              <label className="field-label">Model</label>
              <select
                className="x-select"
                value={model}
                onChange={e => setModel(e.target.value)}
              >
                {MODELS[provider].models.map(m => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">API Key</label>
              <div style={{ position: 'relative' }}>
                <input
                  className="x-input"
                  type={showKey ? 'text' : 'password'}
                  placeholder="Paste your API key…"
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  style={{ paddingRight: 40 }}
                />
                <button
                  className="btn-icon"
                  style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
                  onClick={() => setShowKey(!showKey)}
                >
                  {showKey ? '🙈' : '👁'}
                </button>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Your X Username</label>
              <input
                className="x-input"
                type="text"
                placeholder="e.g. yourhandle"
                value={xUsername.replace('@', '')}
                onChange={e => setXUsername(e.target.value.replace('@', ''))}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={() => setStep(3)}
                disabled={!apiKey.trim() || !xUsername.trim()}
              >
                Continue →
              </button>
            </div>
          </div>
        )}

        {/* Step 3 — Done */}
        {step === 3 && (
          <div className="animate-slide-up" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>✦</div>
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>
              You're all set!
            </h2>
            <p style={{ fontSize: 14, color: 'var(--x-muted)', marginBottom: 28, lineHeight: 1.6 }}>
              TweetMind is now active on X.<br/>
              Open Analyze tab and click Start Deep Analysis when you are ready.
            </p>

            <div className="x-card" style={{ textAlign: 'left', marginBottom: 24 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--x-text)' }}>
                What you can do:
              </div>
              {[
                '✦ Click Post button → AI writes viral tweets',
                '💬 Open a tweet page → AI generates replies',
                '🔁 Click Repost → AI writes quote tweets',
                '📋 Click the extension icon → open your sidebar',
              ].map(item => (
                <div key={item} style={{ fontSize: 13, color: 'var(--x-muted)', padding: '4px 0', lineHeight: 1.4 }}>
                  {item}
                </div>
              ))}
            </div>

            <button
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={handleFinish}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Go to X →'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
