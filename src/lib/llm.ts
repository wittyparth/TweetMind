// Generation router: authenticated backend-only path.
import {
  ensureProviderKeySynced,
  generateWithBackend,
  isBackendConfigured,
  toUserFriendlyApiError,
} from './api'
import { getSettings } from './storage'
import type { Settings, Variant, VoiceProfile } from './storage'

interface LLMResponse {
  variants: Variant[]
}

export interface GenerateVariantsOptions {
  mode?: 'tweet' | 'reply' | 'quote'
  outputMode?: 'short' | 'medium' | 'thread'
  customPrompt?: string
  profile?: VoiceProfile | null
  blocklist?: string[]
  // Viral tweet system params (new)
  tone?: string
  hookStyle?: string
  contentType?: string          // TYPE_01 … TYPE_15
  primaryGoal?: string          // likes / reposts / replies / bookmarks / quotes / follows
  emotion?: string              // awe / amusement / surprise / excitement
  fewShotExamples?: string[]    // top tweet texts for few-shot prompting
  personaModeName?: string      // name of active persona (for logging)
  // Raw idea separate from the full constructed prompt
  rawIdea?: string
}

// ── Model catalog ──────────────────────────────────────────────────────────────

export interface ModelInfo {
  id: string
  label: string
  tier: 'flagship' | 'fast' | 'efficient' | 'reasoning'
}

export interface ProviderConfig {
  label: string
  models: ModelInfo[]
}

const MODELS: Record<Settings['provider'], ProviderConfig> = {
  // ── Anthropic Claude ───────────────────────────────────────────────────────
  anthropic: {
    label: 'Claude (Anthropic)',
    models: [
      { id: 'claude-opus-4-6',              label: 'Claude Opus 4.6 · Flagship',           tier: 'flagship' },
      { id: 'claude-sonnet-4-6',            label: 'Claude Sonnet 4.6 · Smart & Fast',     tier: 'fast' },
      { id: 'claude-haiku-4-5',             label: 'Claude Haiku 4.5 · Fastest',           tier: 'efficient' },
      { id: 'claude-opus-4-5',              label: 'Claude Opus 4.5 (prev gen)',            tier: 'flagship' },
      { id: 'claude-sonnet-4-5',            label: 'Claude Sonnet 4.5 (prev gen)',          tier: 'fast' },
      { id: 'claude-3-7-sonnet-20250219',   label: 'Claude 3.7 Sonnet · Extended Thinking', tier: 'reasoning' },
      { id: 'claude-3-5-sonnet-20241022',   label: 'Claude 3.5 Sonnet (legacy)',            tier: 'fast' },
    ],
  },

  // ── OpenAI ────────────────────────────────────────────────────────────────
  openai: {
    label: 'OpenAI',
    models: [
      { id: 'gpt-5.4',       label: 'GPT-5.4 · Flagship',            tier: 'flagship' },
      { id: 'gpt-5.4-mini',  label: 'GPT-5.4 Mini · Fast',           tier: 'fast' },
      { id: 'gpt-5.4-nano',  label: 'GPT-5.4 Nano · Ultra-cheap',    tier: 'efficient' },
      { id: 'o3',            label: 'o3 · Deep Reasoning',            tier: 'reasoning' },
      { id: 'o4-mini',       label: 'o4-mini · Fast Reasoning',       tier: 'reasoning' },
      { id: 'gpt-4o',        label: 'GPT-4o (legacy)',                tier: 'fast' },
      { id: 'gpt-4o-mini',   label: 'GPT-4o Mini (legacy)',           tier: 'efficient' },
      { id: 'gpt-4-turbo',   label: 'GPT-4 Turbo (legacy)',           tier: 'flagship' },
    ],
  },

  // ── Google Gemini ──────────────────────────────────────────────────────────
  gemini: {
    label: 'Gemini (Google)',
    models: [
      { id: 'gemini-3.1-pro',        label: 'Gemini 3.1 Pro · Flagship 2M ctx',  tier: 'flagship' },
      { id: 'gemini-3.1-flash-lite',  label: 'Gemini 3.1 Flash-Lite · High Volume', tier: 'efficient' },
      { id: 'gemini-2.5-pro',        label: 'Gemini 2.5 Pro · Best Reasoning',   tier: 'flagship' },
      { id: 'gemini-2.5-flash',      label: 'Gemini 2.5 Flash · Balanced',       tier: 'fast' },
      { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite · Mass Scale', tier: 'efficient' },
      { id: 'gemini-2.0-flash',      label: 'Gemini 2.0 Flash (prev gen)',        tier: 'fast' },
      { id: 'gemini-1.5-pro',        label: 'Gemini 1.5 Pro (legacy)',            tier: 'flagship' },
    ],
  },

  // ── Groq (LPU — extremely fast inference) ─────────────────────────────────
  groq: {
    label: 'Groq (⚡ LPU)',
    models: [
      { id: 'llama-3.3-70b-versatile',              label: 'Llama 3.3 70B Versatile',        tier: 'flagship' },
      { id: 'llama-3.1-8b-instant',                  label: 'Llama 3.1 8B Instant · Ultra-fast', tier: 'efficient' },
      { id: 'openai/gpt-oss-120b',                   label: 'GPT-OSS 120B · OpenAI Open Weight', tier: 'flagship' },
      { id: 'openai/gpt-oss-20b',                    label: 'GPT-OSS 20B · High Speed',          tier: 'fast' },
      { id: 'groq/compound',                         label: 'Groq Compound · Web+Code Tools',    tier: 'flagship' },
      { id: 'groq/compound-mini',                    label: 'Groq Compound Mini · Compact+Tools', tier: 'fast' },
      { id: 'llama-3.3-70b-specdec',                 label: 'Llama 3.3 70B SpecDec (fast output)', tier: 'fast' },
      { id: 'llama3-groq-70b-8192-tool-use-preview', label: 'Llama3 70B Tool Use Preview',       tier: 'fast' },
      { id: 'gemma2-9b-it',                          label: 'Gemma 2 9B (Google)',                tier: 'efficient' },
    ],
  },

  // ── OpenRouter (aggregates 200+ models) ───────────────────────────────────
  openrouter: {
    label: 'OpenRouter',
    models: [
      // Anthropic
      { id: 'anthropic/claude-opus-4-6',          label: 'Claude Opus 4.6 · Flagship',         tier: 'flagship' },
      { id: 'anthropic/claude-sonnet-4-6',        label: 'Claude Sonnet 4.6 · Smart+Fast',     tier: 'fast' },
      { id: 'anthropic/claude-3-7-sonnet',        label: 'Claude 3.7 Sonnet · Thinking',       tier: 'reasoning' },
      // OpenAI
      { id: 'openai/gpt-5.4',                     label: 'GPT-5.4 · Flagship',                 tier: 'flagship' },
      { id: 'openai/gpt-5.4-mini',                label: 'GPT-5.4 Mini · Fast',                tier: 'fast' },
      { id: 'openai/o3',                          label: 'o3 · Deep Reasoning',                tier: 'reasoning' },
      { id: 'openai/o4-mini',                     label: 'o4-mini · Fast Reasoning',           tier: 'reasoning' },
      { id: 'openai/gpt-4o',                      label: 'GPT-4o (legacy)',                    tier: 'fast' },
      // Google
      { id: 'google/gemini-3.1-pro',              label: 'Gemini 3.1 Pro · 2M ctx',           tier: 'flagship' },
      { id: 'google/gemini-2.5-pro',              label: 'Gemini 2.5 Pro · Reasoning',        tier: 'flagship' },
      { id: 'google/gemini-2.5-flash',            label: 'Gemini 2.5 Flash · Balanced',       tier: 'fast' },
      { id: 'google/gemini-2.0-flash',            label: 'Gemini 2.0 Flash (prev gen)',       tier: 'fast' },
      // Meta Llama
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct',            tier: 'fast' },
      { id: 'meta-llama/llama-4-maverick',        label: 'Llama 4 Maverick · Multimodal',    tier: 'flagship' },
      { id: 'meta-llama/llama-4-scout',           label: 'Llama 4 Scout · Fast',              tier: 'fast' },
      // DeepSeek
      { id: 'deepseek/deepseek-r2',               label: 'DeepSeek R2 · Reasoning',           tier: 'reasoning' },
      { id: 'deepseek/deepseek-chat',             label: 'DeepSeek Chat · Cost-efficient',    tier: 'efficient' },
      // Mistral
      { id: 'mistralai/devstral-2',               label: 'Devstral 2 · Coding Agent',         tier: 'flagship' },
      { id: 'mistralai/mistral-large',            label: 'Mistral Large',                     tier: 'flagship' },
      { id: 'mistralai/mistral-small',            label: 'Mistral Small · Fast',              tier: 'fast' },
      // xAI Grok
      { id: 'x-ai/grok-4.20',                    label: 'Grok 4.20 · Real-time + Agentic',  tier: 'flagship' },
      { id: 'x-ai/grok-3-beta',                  label: 'Grok 3 Beta',                       tier: 'fast' },
      // Open weight
      { id: 'nousresearch/hermes-3-llama-3.1-405b', label: 'Hermes 3 405B · Open Weight',   tier: 'flagship' },
    ],
  },
}

export { MODELS }

/**
 * Generate tweet variants via the backend.
 *
 * IMPORTANT: `prompt` here is the raw user idea (what they typed), NOT a pre-built
 * prompt string. The backend builds the complete expert prompt from here + profile + params.
 * This eliminates the double-prompt architecture where the LLM received nested instructions.
 */
export async function generateVariants(
  rawIdea: string,
  options: GenerateVariantsOptions = {}
): Promise<LLMResponse> {
  if (!isBackendConfigured()) {
    throw new Error('Backend URL is missing. Set VITE_API_BASE_URL in extension env.')
  }

  const settings = await getSettings()
  const mode = options.mode || 'tweet'
  const outputMode = options.outputMode || 'short'

  try {
    await ensureProviderKeySynced(settings)
    const variants = await generateWithBackend({
      mode,
      request: {
        raw_input: options.rawIdea || rawIdea,
        provider: settings.provider,
        model: settings.model,
        output_mode: outputMode,
        custom_prompt: options.customPrompt,
        blocklist: options.blocklist || options.profile?.blocklist || [],
        profile: options.profile || null,
        // New structured params — backend builds the full expert prompt from these
        tone: options.tone,
        hook_style: options.hookStyle,
        content_type: options.contentType,
        primary_goal: options.primaryGoal,
        emotion: options.emotion,
        few_shot_examples: options.fewShotExamples || [],
        persona_mode_name: options.personaModeName,
      },
    })

    return { variants }
  } catch (error) {
    throw new Error(toUserFriendlyApiError(error))
  }
}
