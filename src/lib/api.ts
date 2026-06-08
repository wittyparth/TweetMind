import { checkSessionHealth, getAccessToken } from './auth'
import { isExtensionContextInvalidatedError } from './runtime'
import type { Settings, Variant, VoiceProfile, Persona } from './storage'

const runtimeEnv = typeof __TWEETMIND_ENV__ === 'object' && __TWEETMIND_ENV__ ? __TWEETMIND_ENV__ : {}
const API_BASE_URL = (runtimeEnv.VITE_API_BASE_URL || '').trim().replace(/\/$/, '')

type GenerateMode = 'tweet' | 'reply' | 'quote'
type OutputMode = 'short' | 'medium' | 'thread'

export interface ProviderKeyStatus {
  provider: Settings['provider']
  key_last4: string
  is_active: boolean
  updated_at: string
}

export type HistoryItemType = 'tweet' | 'reply' | 'quote' | 'analysis'

export interface HistoryVariant {
  text: string
  angle: string
  char_count: number
}

export interface HistoryItem {
  id: string
  type: HistoryItemType
  variants: HistoryVariant[]
  original_tweet?: string | null
  prompt?: string | null
  tone?: string | null
  profile?: VoiceProfile | null
  source_tweet_count?: number | null
  metadata: Record<string, unknown>
  created_at: string
}

interface BackendGenerationRequest {
  raw_input: string
  provider: Settings['provider']
  model: string
  output_mode: OutputMode
  custom_prompt?: string
  blocklist?: string[]
  profile?: VoiceProfile | null
  // Structured viral tweet params
  tone?: string
  hook_style?: string
  content_type?: string          // TYPE_01 … TYPE_15
  primary_goal?: string          // likes / reposts / replies / bookmarks / quotes / follows
  emotion?: string               // awe / amusement / surprise / excitement
  few_shot_examples?: string[]   // top tweet texts for few-shot prompting
  persona_mode_name?: string     // logging only
}

interface BackendGenerationResponse {
  variants: Array<{
    text: string
    angle: string
    char_count: number
    safety: {
      contains_blocked_topic: boolean
      blocked_matches: string[]
    }
  }>
  meta: {
    provider: string
    model: string
    latency_ms: number
    tokens_in: number
    tokens_out: number
  }
}

interface BackendProfileAnalyzeRequest {
  name?: string
  bio?: string
  pinned_tweet?: string
  tweets: Array<{ id?: string; text: string }>
  analysis_tweet_count: number
  custom_prompt?: string
  provider?: string
  model?: string
}

interface BackendProfileResponse {
  profile: VoiceProfile
  source_tweet_count: number
  updated_at: string | null
}

interface BackendKeyStoreResponse {
  provider: Settings['provider']
  key_last4: string
  is_active: boolean
  message: string
}

interface BackendKeyListResponse {
  keys: ProviderKeyStatus[]
}

interface BackendKeyDeleteResponse {
  provider: Settings['provider']
  deleted: boolean
  message: string
}

interface BackendHistoryListResponse {
  items: HistoryItem[]
}

interface BackendHistoryClearResponse {
  cleared: boolean
  deleted_count: number
}

class ApiClientError extends Error {
  code: string
  status?: number

  constructor(message: string, code: string, status?: number) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.status = status
  }
}

const providerKeyFingerprint = new Map<Settings['provider'], string>()

function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type') || ''
  return contentType.toLowerCase().includes('application/json')
}

function parseErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback

  const detail = (payload as { detail?: unknown }).detail
  if (typeof detail === 'string' && detail.trim()) return detail

  const message = (payload as { message?: unknown }).message
  if (typeof message === 'string' && message.trim()) return message

  return fallback
}

function keyFingerprint(apiKey: string): string {
  return `${apiKey.length}:${apiKey.slice(-4)}`
}

async function fetchWithAuth<T>(
  path: string,
  init: RequestInit,
  allowRetryOnUnauthorized: boolean = true
): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiClientError('Backend URL is not configured.', 'BACKEND_NOT_CONFIGURED')
  }

  let accessToken = await getAccessToken()
  if (!accessToken) {
    throw new ApiClientError('Authentication required. Please sign in.', 'AUTH_REQUIRED', 401)
  }

  const request = async (token: string): Promise<Response> => {
    const headers: HeadersInit = {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    }

    return fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
    })
  }

  let response = await request(accessToken)

  if (response.status === 401 && allowRetryOnUnauthorized) {
    const health = await checkSessionHealth()
    if (health.state === 'authenticated') {
      const refreshedToken = await getAccessToken()
      if (refreshedToken) {
        accessToken = refreshedToken
        response = await request(accessToken)
      }
    }
  }

  if (!response.ok) {
    let errorPayload: unknown = null
    if (isJsonResponse(response)) {
      try {
        errorPayload = await response.json()
      } catch {
        errorPayload = null
      }
    }

    const fallback = `Request failed with status ${response.status}.`
    const message = parseErrorMessage(errorPayload, fallback)
    const code = response.status === 401 ? 'AUTH_REQUIRED' : 'API_ERROR'
    throw new ApiClientError(message, code, response.status)
  }

  if (!isJsonResponse(response)) {
    throw new ApiClientError('Backend returned non-JSON response.', 'INVALID_RESPONSE')
  }

  return (await response.json()) as T
}

export function isBackendConfigured(): boolean {
  return Boolean(API_BASE_URL)
}

export async function ensureProviderKeySynced(settings: Settings): Promise<void> {
  if (!isBackendConfigured()) return
  const apiKey = settings.apiKey.trim()
  if (!apiKey) return

  const fingerprint = keyFingerprint(apiKey)
  if (providerKeyFingerprint.get(settings.provider) === fingerprint) return

  await fetchWithAuth('/v1/keys', {
    method: 'POST',
    body: JSON.stringify({
      provider: settings.provider,
      api_key: apiKey,
    }),
  })

  providerKeyFingerprint.set(settings.provider, fingerprint)
}

export async function storeProviderKeyInBackend(
  provider: Settings['provider'],
  apiKey: string
): Promise<ProviderKeyStatus> {
  const trimmedKey = apiKey.trim()
  if (!trimmedKey) {
    throw new ApiClientError('API key is empty.', 'API_KEY_EMPTY')
  }

  const payload = await fetchWithAuth<BackendKeyStoreResponse>('/v1/keys', {
    method: 'POST',
    body: JSON.stringify({
      provider,
      api_key: trimmedKey,
    }),
  })

  providerKeyFingerprint.set(provider, keyFingerprint(trimmedKey))

  return {
    provider: payload.provider,
    key_last4: payload.key_last4,
    is_active: payload.is_active,
    updated_at: new Date().toISOString(),
  }
}

export async function listProviderKeysFromBackend(): Promise<ProviderKeyStatus[]> {
  const payload = await fetchWithAuth<BackendKeyListResponse>('/v1/keys', {
    method: 'GET',
  })
  return payload.keys || []
}

export async function deleteProviderKeyFromBackend(
  provider: Settings['provider']
): Promise<boolean> {
  const payload = await fetchWithAuth<BackendKeyDeleteResponse>(`/v1/keys/${provider}`, {
    method: 'DELETE',
  })

  providerKeyFingerprint.delete(provider)
  return payload.deleted
}

export async function generateWithBackend(args: {
  mode: GenerateMode
  request: BackendGenerationRequest
}): Promise<Variant[]> {
  const payload = await fetchWithAuth<BackendGenerationResponse>(`/v1/generate/${args.mode}`, {
    method: 'POST',
    body: JSON.stringify(args.request),
  })

  if (!Array.isArray(payload.variants) || payload.variants.length !== 3) {
    throw new ApiClientError('Backend returned invalid generation payload.', 'INVALID_RESPONSE')
  }

  return payload.variants.map((item) => ({
    text: item.text,
    angle: item.angle,
    charCount: item.char_count,
  }))
}

export async function analyzeProfileWithBackend(
  request: BackendProfileAnalyzeRequest
): Promise<BackendProfileResponse> {
  const payload = await fetchWithAuth<BackendProfileResponse>('/v1/profile/analyze', {
    method: 'POST',
    body: JSON.stringify(request),
  })

  if (!payload || !payload.profile) {
    throw new ApiClientError('Backend returned invalid profile analysis payload.', 'INVALID_RESPONSE')
  }

  return payload
}

export async function getUsageTodayWithBackend(): Promise<{ generation_count: number; limit: number } | null> {
  if (!isBackendConfigured()) return null

  const payload = await fetchWithAuth<{ generation_count: number; limit: number }>('/v1/usage/today', {
    method: 'GET',
  })

  return {
    generation_count: payload.generation_count,
    limit: payload.limit,
  }
}

export async function getHistoryFromBackend(limit: number = 100): Promise<HistoryItem[]> {
  const clampedLimit = Math.max(1, Math.min(200, Math.floor(limit)))
  const payload = await fetchWithAuth<BackendHistoryListResponse>(`/v1/history?limit=${clampedLimit}`, {
    method: 'GET',
  })

  return Array.isArray(payload.items) ? payload.items : []
}

export async function clearHistoryInBackend(): Promise<number> {
  const payload = await fetchWithAuth<BackendHistoryClearResponse>('/v1/history', {
    method: 'DELETE',
  })
  return payload.deleted_count || 0
}

export async function getPersonasFromBackend(): Promise<Persona[]> {
  const raw = await fetchWithAuth<any[]>('/v1/personas', {
    method: 'GET',
  })
  return raw.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    avatarEmoji: item.avatar_emoji,
    sourceType: item.source_type,
    profile: item.profile_json,
    tags: item.tags,
    isDefault: item.is_default,
    createdAt: new Date(item.created_at).getTime(),
  }))
}

export async function savePersonaToBackend(persona: Persona): Promise<Persona> {
  const payload = await fetchWithAuth<any>('/v1/personas', {
    method: 'POST',
    body: JSON.stringify({
      name: persona.name,
      description: persona.description,
      avatar_emoji: persona.avatarEmoji,
      source_type: persona.sourceType,
      profile: persona.profile,
      tags: persona.tags,
      is_default: persona.isDefault,
    }),
  })
  return {
    ...persona,
    id: payload.id,
    createdAt: new Date(payload.created_at).getTime(),
  }
}

export async function deletePersonaInBackend(personaId: string): Promise<void> {
  await fetchWithAuth(`/v1/personas/${personaId}`, { method: 'DELETE' })
}

export function toUserFriendlyApiError(error: unknown): string {
  if (isExtensionContextInvalidatedError(error)) {
    return 'TweetMind was updated or reloaded. Refresh this X tab once, then open AI again.'
  }

  if (error instanceof ApiClientError) {
    if (error.code === 'BACKEND_NOT_CONFIGURED') {
      return 'Backend URL is missing. Set VITE_API_BASE_URL in the extension env.'
    }
    if (error.code === 'AUTH_REQUIRED') {
      return 'Your session expired. Please sign in again.'
    }
    if (error.code === 'API_KEY_EMPTY') {
      return 'Please paste an API key first.'
    }
    if (error.message) {
      const lower = error.message.toLowerCase()
      if (lower.includes('no active') && lower.includes('key')) {
        return 'No provider key found. Store your API key in Settings first.'
      }
      return error.message
    }
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return 'Request failed. Please try again.'
}