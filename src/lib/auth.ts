import {
  type AuthChangeEvent,
  createClient,
  type Session,
  type SupabaseClient,
  type User,
} from '@supabase/supabase-js'

const runtimeEnv = typeof __TWEETMIND_ENV__ === 'object' && __TWEETMIND_ENV__ ? __TWEETMIND_ENV__ : {}
const SUPABASE_URL = (runtimeEnv.VITE_SUPABASE_URL || '').trim()
const SUPABASE_ANON_KEY = (runtimeEnv.VITE_SUPABASE_ANON_KEY || '').trim()
const API_BASE_URL = (runtimeEnv.VITE_API_BASE_URL || '').trim().replace(/\/$/, '')
const EMAIL_REDIRECT_TO = (runtimeEnv.VITE_SUPABASE_EMAIL_REDIRECT_TO || '').trim()

const STORAGE_KEY = 'tweetmind.supabase.auth'
const REFRESH_SKEW_MS = 60_000
const SESSION_RECHECK_INTERVAL_MS = 5 * 60_000

let client: SupabaseClient | null = null

export type SessionHealthState = 'authenticated' | 'unauthenticated' | 'misconfigured'

export interface SessionHealth {
  state: SessionHealthState
  session: Session | null
  user: User | null
  message: string | null
  warning: string | null
}

type BackendTokenValidation = 'ok' | 'invalid' | 'skipped' | 'transient_error'

interface BackendValidationResult {
  status: BackendTokenValidation
  message: string | null
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local)
}

function hasChromeIdentity() {
  return typeof chrome !== 'undefined' && Boolean(chrome.identity?.launchWebAuthFlow)
}

function localStorageAdapter() {
  return {
    async getItem(key: string): Promise<string | null> {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    },
    async setItem(key: string, value: string): Promise<void> {
      try {
        localStorage.setItem(key, value)
      } catch {
        // Ignore write failure in non-browser-like contexts.
      }
    },
    async removeItem(key: string): Promise<void> {
      try {
        localStorage.removeItem(key)
      } catch {
        // Ignore remove failure in non-browser-like contexts.
      }
    },
  }
}

function chromeStorageAdapter() {
  return {
    async getItem(key: string): Promise<string | null> {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (result) => {
          resolve((result[key] as string | undefined) || null)
        })
      })
    },
    async setItem(key: string, value: string): Promise<void> {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => resolve())
      })
    },
    async removeItem(key: string): Promise<void> {
      return new Promise((resolve) => {
        chrome.storage.local.remove([key], () => resolve())
      })
    },
  }
}

function getStorageAdapter() {
  if (hasChromeStorage()) return chromeStorageAdapter()
  return localStorageAdapter()
}

function launchWebAuthFlow(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!hasChromeIdentity()) {
      reject(new Error('Chrome identity API is unavailable.'))
      return
    }

    chrome.identity.launchWebAuthFlow(
      {
        url,
        interactive: true,
      },
      (redirectedTo) => {
        const runtimeError = chrome.runtime.lastError
        if (runtimeError) {
          reject(new Error(runtimeError.message || 'OAuth flow failed.'))
          return
        }

        if (!redirectedTo) {
          reject(new Error('OAuth flow did not return callback URL.'))
          return
        }

        resolve(redirectedTo)
      }
    )
  })
}

interface OAuthCallbackPayload {
  code: string | null
  accessToken: string | null
  refreshToken: string | null
  error: string | null
}

function parseOAuthCallback(urlValue: string): OAuthCallbackPayload {
  const parsed = new URL(urlValue)
  const query = parsed.searchParams
  const hash = new URLSearchParams(parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash)

  const code = query.get('code') || hash.get('code')
  const accessToken = query.get('access_token') || hash.get('access_token')
  const refreshToken = query.get('refresh_token') || hash.get('refresh_token')
  const oauthError =
    query.get('error_description') ||
    query.get('error') ||
    hash.get('error_description') ||
    hash.get('error')

  return {
    code,
    accessToken,
    refreshToken,
    error: oauthError,
  }
}

function getEmailConfirmationRedirectUrl(): string | null {
  if (!EMAIL_REDIRECT_TO) return null
  const lower = EMAIL_REDIRECT_TO.toLowerCase()
  if (!(lower.startsWith('http://') || lower.startsWith('https://'))) return null
  return EMAIL_REDIRECT_TO
}

async function consumeSessionFromCurrentUrl(): Promise<void> {
  const supabase = getClient()
  if (!supabase || typeof window === 'undefined') return

  const payload = parseOAuthCallback(window.location.href)

  if (payload.code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(payload.code)
    if (!exchanged.error && exchanged.data.session) {
      const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.search}`
      window.history.replaceState(null, '', cleanUrl)
    }
    return
  }

  if (!payload.accessToken || !payload.refreshToken) {
    return
  }

  const sessionSet = await supabase.auth.setSession({
    access_token: payload.accessToken,
    refresh_token: payload.refreshToken,
  })

  if (!sessionSet.error && sessionSet.data.session) {
    const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.search}`
    window.history.replaceState(null, '', cleanUrl)
  }
}

function getConfigIssues(): string[] {
  const issues: string[] = []
  if (!SUPABASE_URL) issues.push('VITE_SUPABASE_URL is missing.')
  if (!SUPABASE_ANON_KEY) issues.push('VITE_SUPABASE_ANON_KEY is missing.')
  return issues
}

export function getAuthConfigIssues(): string[] {
  return getConfigIssues()
}

export function isSupabaseConfigured(): boolean {
  return getConfigIssues().length === 0
}

function getClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null
  if (client) return client

  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: STORAGE_KEY,
      storage: getStorageAdapter(),
    },
  })
  return client
}

function isExpiringSoon(session: Session): boolean {
  if (!session.expires_at) return false
  const expiryMs = session.expires_at * 1000
  return expiryMs <= Date.now() + REFRESH_SKEW_MS
}

async function getSessionWithRefresh(): Promise<{ session: Session | null; message: string | null }> {
  const supabase = getClient()
  if (!supabase) {
    return { session: null, message: getConfigIssues().join(' ') }
  }

  const { data, error } = await supabase.auth.getSession()
  if (error) {
    return { session: null, message: error.message }
  }

  let session = data.session
  if (!session) {
    return { session: null, message: null }
  }

  if (!isExpiringSoon(session)) {
    return { session, message: null }
  }

  const refreshed = await supabase.auth.refreshSession()
  if (refreshed.error || !refreshed.data.session) {
    await supabase.auth.signOut()
    return {
      session: null,
      message: refreshed.error?.message || 'Session refresh failed. Please sign in again.',
    }
  }

  session = refreshed.data.session
  return { session, message: null }
}

async function validateTokenWithBackend(accessToken: string): Promise<BackendValidationResult> {
  if (!API_BASE_URL) {
    return {
      status: 'skipped',
      message: 'VITE_API_BASE_URL is missing. Backend auth validation skipped.',
    }
  }

  try {
    const response = await fetch(`${API_BASE_URL}/v1/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })

    if (response.ok) return { status: 'ok', message: null }
    if (response.status === 401 || response.status === 403) {
      return { status: 'invalid', message: 'Session rejected by backend auth.' }
    }

    return {
      status: 'transient_error',
      message: `Backend check returned status ${response.status}.`,
    }
  } catch {
    return {
      status: 'transient_error',
      message: 'Backend session check unavailable. Using local session only for now.',
    }
  }
}

export async function checkSessionHealth(): Promise<SessionHealth> {
  if (!isSupabaseConfigured()) {
    return {
      state: 'misconfigured',
      session: null,
      user: null,
      message: getConfigIssues().join(' '),
      warning: null,
    }
  }

  const supabase = getClient()
  if (!supabase) {
    return {
      state: 'misconfigured',
      session: null,
      user: null,
      message: getConfigIssues().join(' '),
      warning: null,
    }
  }

  await consumeSessionFromCurrentUrl()

  const { session, message } = await getSessionWithRefresh()
  if (!session) {
    return {
      state: 'unauthenticated',
      session: null,
      user: null,
      message,
      warning: null,
    }
  }

  let backendResult = await validateTokenWithBackend(session.access_token)
  if (backendResult.status === 'invalid') {
    const refreshed = await supabase.auth.refreshSession()
    if (refreshed.error || !refreshed.data.session) {
      await supabase.auth.signOut()
      return {
        state: 'unauthenticated',
        session: null,
        user: null,
        message: refreshed.error?.message || 'Session expired. Please sign in again.',
        warning: null,
      }
    }

    backendResult = await validateTokenWithBackend(refreshed.data.session.access_token)
    if (backendResult.status === 'invalid') {
      await supabase.auth.signOut()
      return {
        state: 'unauthenticated',
        session: null,
        user: null,
        message: 'Session is no longer valid. Please sign in again.',
        warning: null,
      }
    }

    return {
      state: 'authenticated',
      session: refreshed.data.session,
      user: refreshed.data.session.user,
      message: null,
      warning: backendResult.status === 'transient_error' ? backendResult.message : null,
    }
  }

  return {
    state: 'authenticated',
    session,
    user: session.user,
    message: null,
    warning: backendResult.status === 'transient_error' ? backendResult.message : null,
  }
}

export async function signInWithEmail(email: string, password: string): Promise<string | null> {
  const supabase = getClient()
  if (!supabase) return getConfigIssues().join(' ')

  const { error } = await supabase.auth.signInWithPassword({ email, password })
  return error ? error.message : null
}

export async function signUpWithEmail(email: string, password: string): Promise<string | null> {
  const supabase = getClient()
  if (!supabase) return getConfigIssues().join(' ')

  const emailRedirectTo = getEmailConfirmationRedirectUrl()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      ...(emailRedirectTo ? { emailRedirectTo } : {}),
    },
  })
  if (error) return error.message

  if (!data.session && data.user && !data.user.confirmed_at) {
    return 'Check your email and confirm your account. After confirmation, return to the extension and sign in if needed.'
  }

  return null
}

export async function signInWithGoogle(): Promise<string | null> {
  const supabase = getClient()
  if (!supabase) return getConfigIssues().join(' ')

  if (!hasChromeIdentity()) {
    return 'Google sign-in requires Chrome extension identity permission.'
  }

  const redirectTo = chrome.identity.getRedirectURL('supabase-auth')
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  })

  if (error || !data?.url) {
    return error?.message || 'Could not start Google sign-in.'
  }

  let callbackUrl: string
  try {
    callbackUrl = await launchWebAuthFlow(data.url)
  } catch (flowError) {
    return toFriendlyAuthError(flowError)
  }

  const payload = parseOAuthCallback(callbackUrl)
  if (payload.error) {
    return toFriendlyAuthError(payload.error)
  }

  if (payload.code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(payload.code)
    if (exchanged.error || !exchanged.data.session) {
      return exchanged.error?.message || 'Google login failed during code exchange.'
    }
    return null
  }

  if (payload.accessToken && payload.refreshToken) {
    const sessionSet = await supabase.auth.setSession({
      access_token: payload.accessToken,
      refresh_token: payload.refreshToken,
    })
    if (sessionSet.error || !sessionSet.data.session) {
      return sessionSet.error?.message || 'Google login failed while setting session.'
    }
    return null
  }

  return 'Google login callback was invalid. Please try again.'
}

export async function signOutFromExtension(): Promise<void> {
  const supabase = getClient()
  if (!supabase) return
  await supabase.auth.signOut()
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const supabase = getClient()
  if (!supabase) return () => undefined

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session)
  })

  return () => {
    data.subscription.unsubscribe()
  }
}

export function getSessionRecheckIntervalMs(): number {
  return SESSION_RECHECK_INTERVAL_MS
}

export async function getAccessToken(): Promise<string | null> {
  const { session } = await getSessionWithRefresh()
  return session?.access_token || null
}

export async function getCurrentUserEmail(): Promise<string | null> {
  const { session } = await getSessionWithRefresh()
  return session?.user?.email || null
}

export function toFriendlyAuthError(error: unknown): string {
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : 'Authentication failed.'

  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Email not confirmed. Please verify your inbox first.'
  }
  if (lower.includes('popup') || lower.includes('user cancelled') || lower.includes('cancelled')) {
    return 'Sign-in was cancelled before completion.'
  }
  if (lower.includes('access_denied')) {
    return 'Google access was denied. Please grant permission and try again.'
  }
  if (lower.includes('network')) {
    return 'Network issue. Check connection and try again.'
  }
  return message
}