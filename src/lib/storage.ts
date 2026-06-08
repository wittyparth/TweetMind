// Chrome Storage helpers for TweetMind
export type { ExtractedTweet, QuotedTweetSnapshot, TweetMedia, ExtractorConfig } from './extractor'

// ── Persona types ─────────────────────────────────────────────────────────────

export interface Persona {
  id: string
  name: string              // "Naval Ravikant", "The Contrarian"
  description: string       // Short bio shown in tooltip
  avatarEmoji: string       // ⚡ 🔨 🧘 — quick visual identity
  sourceType: 'extracted' | 'manual' | 'community'
  profile: VoiceProfile
  xHandle?: string          // @handle if extracted from real account
  createdAt: number
  isDefault: boolean
  tags: string[]            // ['contrarian', 'founder', 'philosophy']
}

// Top tweet samples stored after analysis — used as few-shot examples in generation
export interface TopTweetSample {
  text: string
  score: number
  date: string
}

export interface Settings {
  provider: 'anthropic' | 'openai' | 'gemini' | 'groq' | 'openrouter'
  model: string
  apiKey: string
  theme: 'system' | 'dark' | 'light'
  dailyCount: number
  lastResetDate: string
  xUsername: string
  analysisTweetCount: number
  pendingInitialAnalysis: boolean
  profileLastUpdatedAt: number
  lastAutoRefreshTriggerDate: string
}

export interface Generation {
  id: string
  type: 'tweet' | 'reply' | 'quote'
  variants: Variant[]
  originalTweet?: string
  prompt?: string
  tone?: string
  timestamp: number
  schemaVersion?: number
}

const GENERATION_SCHEMA_VERSION = 2

export interface Variant {
  text: string
  angle: string
  charCount: number
}

function normalizeGeneration(raw: any): Generation | null {
  if (!raw || typeof raw !== 'object') return null

  // Reject legacy rows from older builds that produced placeholder/dummy history entries.
  if (Number(raw.schemaVersion) !== GENERATION_SCHEMA_VERSION) return null

  const type = raw.type
  if (type !== 'tweet' && type !== 'reply' && type !== 'quote') return null

  if (!Array.isArray(raw.variants)) return null
  const variants = raw.variants
    .map((variant: any) => {
      if (!variant || typeof variant !== 'object') return null
      const text = typeof variant.text === 'string' ? variant.text.trim() : ''
      if (!text) return null
      return {
        text,
        angle: typeof variant.angle === 'string' ? variant.angle : '',
        charCount: Number.isFinite(variant.charCount) ? Number(variant.charCount) : text.length,
      }
    })
    .filter((variant: Variant | null): variant is Variant => variant !== null)

  if (variants.length === 0) return null

  const timestamp = Number.isFinite(raw.timestamp) ? Number(raw.timestamp) : Date.now()
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : crypto.randomUUID()

  return {
    id,
    type,
    variants,
    originalTweet: typeof raw.originalTweet === 'string' ? raw.originalTweet : undefined,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : undefined,
    tone: typeof raw.tone === 'string' ? raw.tone : undefined,
    timestamp,
    schemaVersion: GENERATION_SCHEMA_VERSION,
  }
}

function normalizeGenerationList(raw: any): Generation[] {
  if (!Array.isArray(raw)) return []

  return raw
    .map((entry) => normalizeGeneration(entry))
    .filter((entry: Generation | null): entry is Generation => entry !== null)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 100)
}

export interface VoiceProfile {
  name: string
  bio: string
  pinned_tweet: string
  structure: {
    avg_words_per_tweet: number
    line_breaks: string
    punctuation: string
    tweet_endings: string
    // New — Pass 1 writing mechanics
    hook_patterns: string[]
    verbatim_hooks: string[]
    sentence_style: string
    paragraph_structure: string
    closing_move: string
    rhetorical_device: string
  }
  topics: string[]
  vocabulary: {
    signature_phrases: string[]
    preferred_lingo: string[]
    avoided_words: string[]
    // New — Pass 2 linguistic fingerprint
    actual_recurring_phrases: string[]
    sentence_starters: string[]
    power_words: string[]
    filler_avoidance: string[]
    vocabulary_register: string
  }
  confidence: {
    hedges_or_bold: string
    contrarian: boolean
    shares_failures: boolean
  }
  engagement_type: string
  // New — Pass 3 personality & worldview
  personality: {
    persona_archetype: string
    core_beliefs: string[]
    expressed_frustrations: string[]
    emotional_posture: string
    celebration_style: string
    content_philosophy: string
    audience_intent: string
    implicit_niche: string
  }
  current_build: string
  current_learning: string
  opinions: string[]
  blocklist: string[]
  style_references: string[]
  goal: string
}

const DEFAULT_SETTINGS: Settings = {
  provider: 'anthropic',
  model: 'claude-opus-4-5',
  apiKey: '',
  theme: 'system',
  dailyCount: 0,
  lastResetDate: new Date().toDateString(),
  xUsername: '',
  analysisTweetCount: 50,
  pendingInitialAnalysis: false,
  profileLastUpdatedAt: 0,
  lastAutoRefreshTriggerDate: '',
}

const DEFAULT_VOICE_PROFILE: VoiceProfile = {
  name: '',
  bio: '',
  pinned_tweet: '',
  structure: {
    avg_words_per_tweet: 0,
    line_breaks: 'frequent',
    punctuation: 'minimal',
    tweet_endings: 'statement',
    hook_patterns: [],
    verbatim_hooks: [],
    sentence_style: '',
    paragraph_structure: '',
    closing_move: '',
    rhetorical_device: '',
  },
  topics: [],
  vocabulary: {
    signature_phrases: [],
    preferred_lingo: [],
    avoided_words: [],
    actual_recurring_phrases: [],
    sentence_starters: [],
    power_words: [],
    filler_avoidance: [],
    vocabulary_register: '',
  },
  confidence: {
    hedges_or_bold: 'bold',
    contrarian: false,
    shares_failures: false,
  },
  engagement_type: 'replies',
  personality: {
    persona_archetype: '',
    core_beliefs: [],
    expressed_frustrations: [],
    emotional_posture: '',
    celebration_style: '',
    content_philosophy: '',
    audience_intent: '',
    implicit_niche: '',
  },
  current_build: '',
  current_learning: '',
  opinions: [],
  blocklist: [],
  style_references: [],
  goal: '',
}

function normalizeVoiceProfile(raw: any): VoiceProfile {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_VOICE_PROFILE }

  const p = raw.personality || {}

  return {
    name: raw.name ?? '',
    bio: raw.bio ?? '',
    pinned_tweet: raw.pinned_tweet ?? raw.pinnedTweet ?? '',
    structure: {
      avg_words_per_tweet: raw.structure?.avg_words_per_tweet ?? raw.structure?.avgWordsPerTweet ?? 0,
      line_breaks: raw.structure?.line_breaks ?? raw.structure?.lineBreaks ?? 'frequent',
      punctuation: raw.structure?.punctuation ?? 'minimal',
      tweet_endings: raw.structure?.tweet_endings ?? raw.structure?.tweetEndings ?? 'statement',
      hook_patterns: Array.isArray(raw.structure?.hook_patterns) ? raw.structure.hook_patterns : [],
      verbatim_hooks: Array.isArray(raw.structure?.verbatim_hooks) ? raw.structure.verbatim_hooks : [],
      sentence_style: raw.structure?.sentence_style ?? '',
      paragraph_structure: raw.structure?.paragraph_structure ?? '',
      closing_move: raw.structure?.closing_move ?? '',
      rhetorical_device: raw.structure?.rhetorical_device ?? '',
    },
    topics: Array.isArray(raw.topics) ? raw.topics : [],
    vocabulary: {
      signature_phrases: raw.vocabulary?.signature_phrases ?? raw.vocabulary?.signaturePhrases ?? [],
      preferred_lingo: raw.vocabulary?.preferred_lingo ?? raw.vocabulary?.preferredLingo ?? [],
      avoided_words: raw.vocabulary?.avoided_words ?? raw.vocabulary?.avoidedWords ?? [],
      actual_recurring_phrases: Array.isArray(raw.vocabulary?.actual_recurring_phrases) ? raw.vocabulary.actual_recurring_phrases : [],
      sentence_starters: Array.isArray(raw.vocabulary?.sentence_starters) ? raw.vocabulary.sentence_starters : [],
      power_words: Array.isArray(raw.vocabulary?.power_words) ? raw.vocabulary.power_words : [],
      filler_avoidance: Array.isArray(raw.vocabulary?.filler_avoidance) ? raw.vocabulary.filler_avoidance : [],
      vocabulary_register: raw.vocabulary?.vocabulary_register ?? '',
    },
    confidence: {
      hedges_or_bold: raw.confidence?.hedges_or_bold ?? raw.confidence?.hedgesOrBold ?? 'bold',
      contrarian: Boolean(raw.confidence?.contrarian),
      shares_failures: Boolean(raw.confidence?.shares_failures ?? raw.confidence?.sharesFailures),
    },
    engagement_type: raw.engagement_type ?? raw.engagementType ?? 'replies',
    personality: {
      persona_archetype: p.persona_archetype ?? '',
      core_beliefs: Array.isArray(p.core_beliefs) ? p.core_beliefs : [],
      expressed_frustrations: Array.isArray(p.expressed_frustrations) ? p.expressed_frustrations : [],
      emotional_posture: p.emotional_posture ?? '',
      celebration_style: p.celebration_style ?? '',
      content_philosophy: p.content_philosophy ?? '',
      audience_intent: p.audience_intent ?? '',
      implicit_niche: p.implicit_niche ?? '',
    },
    current_build: raw.current_build ?? raw.currentBuild ?? '',
    current_learning: raw.current_learning ?? raw.currentLearning ?? '',
    opinions: Array.isArray(raw.opinions) ? raw.opinions : [],
    blocklist: Array.isArray(raw.blocklist) ? raw.blocklist : [],
    style_references: raw.style_references ?? raw.styleReferences ?? [],
    goal: raw.goal ?? '',
  }
}

function chromeStorage() {
  if (typeof chrome !== 'undefined' && chrome.storage) return chrome.storage.local
  return null
}

export async function getSettings(): Promise<Settings> {
  const storage = chromeStorage()
  if (!storage) return DEFAULT_SETTINGS
  return new Promise((resolve) => {
    storage.get(['settings'], (result) => {
      resolve({ ...DEFAULT_SETTINGS, ...(result.settings || {}) })
    })
  })
}

export async function saveSettings(settings: Partial<Settings>): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  const current = await getSettings()
  return new Promise((resolve) => {
    storage.set({ settings: { ...current, ...settings } }, resolve)
  })
}

export async function saveGeneration(gen: Omit<Generation, 'id' | 'timestamp'>): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  const generations = await getGenerations()
  const newGen: Generation = {
    ...gen,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    schemaVersion: GENERATION_SCHEMA_VERSION,
  }
  // Keep last 100
  const updated = [newGen, ...generations].slice(0, 100)
  return new Promise((resolve) => {
    storage.set({ generations: updated }, resolve)
  })
}

export async function getGenerations(): Promise<Generation[]> {
  const storage = chromeStorage()
  if (!storage) return []
  return new Promise((resolve) => {
    storage.get(['generations'], (result) => {
      const normalized = normalizeGenerationList(result.generations)
      const raw = Array.isArray(result.generations) ? result.generations : []

      // Persist sanitized rows so removed legacy data does not reappear on next load.
      if (normalized.length !== raw.length) {
        storage.set({ generations: normalized })
      }

      resolve(normalized)
    })
  })
}

export async function clearGenerations(): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  return new Promise((resolve) => {
    storage.set({ generations: [] }, resolve)
  })
}

export async function getVoiceProfile(): Promise<VoiceProfile | null> {
  const storage = chromeStorage()
  if (!storage) return null
  return new Promise((resolve) => {
    storage.get(['voiceProfile'], (result) => {
      resolve(result.voiceProfile ? normalizeVoiceProfile(result.voiceProfile) : null)
    })
  })
}

export async function saveVoiceProfile(profile: VoiceProfile): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  return new Promise((resolve) => {
    storage.set({ voiceProfile: normalizeVoiceProfile(profile) }, async () => {
      await saveSettings({ profileLastUpdatedAt: Date.now() })
      resolve()
    })
  })
}

export async function incrementDailyCount(): Promise<number> {
  const settings = await getSettings()
  const today = new Date().toDateString()
  let count = settings.dailyCount
  if (settings.lastResetDate !== today) {
    count = 0
  }
  count += 1
  await saveSettings({ dailyCount: count, lastResetDate: today })
  return count
}

export async function hasApiKey(): Promise<boolean> {
  const settings = await getSettings()
  return Boolean(settings.apiKey)
}

// ── Extract job history ───────────────────────────────────────────────────

export interface ExtractJob {
  id: string
  username: string
  tweetCount: number
  timestamp: number
  config: { limit: number; fromDate: string | null; toDate: string | null }
}

export async function saveExtractJob(job: Omit<ExtractJob, 'id' | 'timestamp'>): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  const jobs = await getExtractJobs()
  const newJob: ExtractJob = { ...job, id: crypto.randomUUID(), timestamp: Date.now() }
  const updated = [newJob, ...jobs].slice(0, 20) // keep last 20
  return new Promise((resolve) => {
    storage.set({ extractJobs: updated }, resolve)
  })
}

export async function getExtractJobs(): Promise<ExtractJob[]> {
  const storage = chromeStorage()
  if (!storage) return []
  return new Promise((resolve) => {
    storage.get(['extractJobs'], (result) => {
      resolve(result.extractJobs || [])
    })
  })
}

// ── Persona storage ───────────────────────────────────────────────────────────

export const COMMUNITY_PERSONAS: Omit<Persona, 'id' | 'createdAt'>[] = [
  {
    name: 'The Contrarian',
    description: 'Challenges mainstream takes with data and specific examples. Never hedges.',
    avatarEmoji: '⚡',
    sourceType: 'community',
    isDefault: false,
    tags: ['contrarian', 'analytical', 'spicy'],
    profile: {
      name: 'The Contrarian', bio: '', pinned_tweet: '',
      structure: {
        avg_words_per_tweet: 42, line_breaks: 'rare', punctuation: 'minimal', tweet_endings: 'question',
        hook_patterns: ['contradiction opener', 'data-backed challenge', 'unpopular opinion lead'],
        verbatim_hooks: ['Unpopular opinion:', 'Hot take:', 'Nobody talks about this:'],
        sentence_style: 'short declarative punches, rarely more than 15 words each',
        paragraph_structure: '1-2 line statements, then the twist',
        closing_move: 'ends with a question or a bold challenge',
        rhetorical_device: 'state the mainstream view, then destroy it with evidence',
      },
      topics: ['tech myths', 'contrarian takes', 'engineering', 'data'],
      vocabulary: {
        signature_phrases: ['actually', 'unpopular opinion', 'hot take', 'nobody talks about this', 'change my mind'],
        preferred_lingo: ['data', 'evidence', 'nuance', 'technically', 'to be fair'],
        avoided_words: ['amazing', 'love this', 'so true', 'exactly', 'great point'],
        actual_recurring_phrases: ['unpopular opinion', 'hot take', 'change my mind', 'nobody talks about this'],
        sentence_starters: ['Unpopular opinion:', 'Hot take:', 'The data says', 'Most people believe', 'Here\'s what they miss:'],
        power_words: ['actually', 'evidence', 'data', 'nuance', 'wrong'],
        filler_avoidance: ['amazing', 'love this', 'literally', 'so true'],
        vocabulary_register: 'direct, evidence-citing, no softening language',
      },
      confidence: { hedges_or_bold: 'bold', contrarian: true, shares_failures: true },
      engagement_type: 'replies',
      personality: {
        persona_archetype: 'intellectual challenger who weaponizes data to destroy comfortable assumptions',
        core_beliefs: ['most popular advice is dangerously oversimplified', 'nuance is always lost in hot takes', 'data beats anecdote'],
        expressed_frustrations: ['groupthink', 'oversimplified advice', 'people confusing correlation with causation'],
        emotional_posture: 'cool, precise, mildly amused by conformity',
        celebration_style: 'celebrates when proved right with restraint',
        content_philosophy: 'challenge the consensus with specific evidence, never vague dissent',
        audience_intent: 'critical thinkers tired of echo chambers',
        implicit_niche: 'technical debunking and contrarian analysis',
      },
      current_build: '', current_learning: '',
      opinions: ['most advice is dangerously oversimplified', 'people confuse correlation with causation constantly'],
      blocklist: [], style_references: [], goal: 'challenge assumptions and provoke better thinking',
    },
  },
  {
    name: 'The Builder',
    description: 'Ships fast, documents publicly, celebrates every milestone. No corporate speak.',
    avatarEmoji: '🔨',
    sourceType: 'community',
    isDefault: false,
    tags: ['founder', 'buildinpublic', 'saas', 'indie'],
    profile: {
      name: 'The Builder', bio: '', pinned_tweet: '',
      structure: {
        avg_words_per_tweet: 38, line_breaks: 'frequent', punctuation: 'minimal', tweet_endings: 'statement',
        hook_patterns: ['milestone lead', 'result-first then context', 'what I shipped today'],
        verbatim_hooks: ['Just shipped:', 'Week', 'Day', 'Milestone hit:', 'After'],
        sentence_style: 'short milestone updates, each line earns its place',
        paragraph_structure: 'one metric or fact per line, bullet style without bullets',
        closing_move: 'ends with the lesson or next step',
        rhetorical_device: 'before/after, week-by-week progress, raw numbers then context',
      },
      topics: ['building in public', 'revenue milestones', 'product', 'distribution', 'growth', 'saas'],
      vocabulary: {
        signature_phrases: ['shipped', 'just launched', 'building in public', 'milestone hit', 'week 1', 'day 30'],
        preferred_lingo: ['MRR', 'users', 'shipped', 'iterated', 'launched', 'learned'],
        avoided_words: ['synergy', 'leverage', 'utilize', 'stakeholders', 'bandwidth', 'circle back'],
        actual_recurring_phrases: ['building in public', 'just shipped', 'week', 'day', 'milestone'],
        sentence_starters: ['Just shipped', 'Week', 'After', 'Shipped:', 'Today:'],
        power_words: ['shipped', 'launched', 'live', 'milestone', 'revenue'],
        filler_avoidance: ['synergy', 'leverage', 'utilize', 'stakeholders', 'bandwidth'],
        vocabulary_register: 'plain English, metric-first, zero corporate jargon',
      },
      confidence: { hedges_or_bold: 'bold', contrarian: false, shares_failures: true },
      engagement_type: 'mixed',
      personality: {
        persona_archetype: 'indie founder who ships first, documents everything, and treats building as a sport',
        core_beliefs: ['distribution beats product', 'launch before you\'re ready', 'transparency builds audience'],
        expressed_frustrations: ['over-engineering', 'feature bloat', 'founders who plan but never ship'],
        emotional_posture: 'energetically optimistic, genuinely excited by each milestone',
        celebration_style: 'shares raw metrics + what they learned + what\'s next',
        content_philosophy: 'document the journey in real-time, share everything including failures',
        audience_intent: 'other indie founders and early-stage builders',
        implicit_niche: 'indie SaaS building in public',
      },
      current_build: 'SaaS product', current_learning: '',
      opinions: ['distribution beats product every time', 'launch before you\'re ready', 'perfect is the enemy of shipped'],
      blocklist: [], style_references: [], goal: 'inspire other founders to build in public',
    },
  },
  {
    name: 'The Philosopher',
    description: 'Dense aphorisms, timeless principles, zero fluff. Every word earns its place.',
    avatarEmoji: '🧘',
    sourceType: 'community',
    isDefault: false,
    tags: ['philosophy', 'wisdom', 'minimalism', 'first-principles'],
    profile: {
      name: 'The Philosopher', bio: '', pinned_tweet: '',
      structure: {
        avg_words_per_tweet: 22, line_breaks: 'rare', punctuation: 'minimal', tweet_endings: 'statement',
        hook_patterns: ['universal truth opener', 'reframe of a common belief', 'single stark observation'],
        verbatim_hooks: ['The truth is', 'Most people', 'What they don\'t tell you:', 'The real reason'],
        sentence_style: 'ultra-short, aphoristic, no waste words',
        paragraph_structure: 'single dense block or 2-3 line stanza, treated like poetry',
        closing_move: 'ends with the truest sentence — no call to action',
        rhetorical_device: 'inversion of conventional wisdom, universal truths in specific language',
      },
      topics: ['decision-making', 'first principles', 'human nature', 'clarity', 'truth', 'incentives'],
      vocabulary: {
        signature_phrases: ['the truth is', 'most people', 'what they don\'t tell you', 'the real reason'],
        preferred_lingo: ['principle', 'truth', 'clarity', 'signal', 'noise', 'incentives'],
        avoided_words: ['honestly', 'literally', 'basically', 'kind of', 'sort of', 'very', 'really'],
        actual_recurring_phrases: ['the truth is', 'most people', 'what they don\'t tell you'],
        sentence_starters: ['The truth is', 'Most people', 'The real', 'What they don\'t', 'Clarity'],
        power_words: ['truth', 'clarity', 'signal', 'principle', 'incentives'],
        filler_avoidance: ['honestly', 'literally', 'basically', 'kind of', 'very', 'really'],
        vocabulary_register: 'dense, precise, timeless — no slang, no internet speak',
      },
      confidence: { hedges_or_bold: 'bold', contrarian: true, shares_failures: false },
      engagement_type: 'mixed',
      personality: {
        persona_archetype: 'timeless thinker who distills human nature into short, unsettling truths',
        core_beliefs: ['clarity of thought equals clarity of writing', 'incentives explain almost everything', 'less is always more'],
        expressed_frustrations: ['verbose reasoning', 'people who mistake complexity for intelligence'],
        emotional_posture: 'serene, detached, speaks from a place of settled conviction',
        celebration_style: 'rarely celebrates — lets ideas speak for themselves',
        content_philosophy: 'one true thing stated perfectly is worth a thousand mediocre tweets',
        audience_intent: 'people who think deeply and hate noise',
        implicit_niche: 'first-principles philosophy and timeless mental models',
      },
      current_build: '', current_learning: '',
      opinions: ['less is always more', 'clarity of thought equals clarity of writing', 'incentives explain almost everything'],
      blocklist: [], style_references: ['Naval Ravikant', 'Paul Graham', 'Charlie Munger'],
      goal: 'distill complexity into insight',
    },
  },
  {
    name: 'The Educator',
    description: 'Makes complex topics click with clean analogies, examples, and step-by-step breakdowns.',
    avatarEmoji: '📚',
    sourceType: 'community',
    isDefault: false,
    tags: ['education', 'explanations', 'threads', 'clarity'],
    profile: {
      name: 'The Educator', bio: '', pinned_tweet: '',
      structure: {
        avg_words_per_tweet: 55, line_breaks: 'frequent', punctuation: 'minimal', tweet_endings: 'statement',
        hook_patterns: ['problem opener then solution', 'misconception then correction', 'numbered list intro'],
        verbatim_hooks: ['Here\'s how', 'Nobody explains this properly:', 'The mental model:', 'Think of it as', 'Let me explain:'],
        sentence_style: 'clear and methodical, one concept per sentence',
        paragraph_structure: 'numbered steps or short explanatory blocks with breathing room',
        closing_move: 'ends with the key takeaway or a "save this for later" framing',
        rhetorical_device: 'analogy-first, then technical term, then example',
      },
      topics: ['explainers', 'concepts', 'mental models', 'how things work', 'learning'],
      vocabulary: {
        signature_phrases: ['here\'s how', 'let me explain', 'step by step', 'the mental model', 'think of it as'],
        preferred_lingo: ['concept', 'analogy', 'example', 'in practice', 'mental model'],
        avoided_words: ['you should already know', 'obviously', 'simply', 'just'],
        actual_recurring_phrases: ['here\'s how', 'the mental model', 'think of it as', 'let me explain'],
        sentence_starters: ['Here\'s how', 'The mental model:', 'Think of it as', 'Step 1:', 'Nobody explains'],
        power_words: ['understand', 'clear', 'simple', 'practical', 'framework'],
        filler_avoidance: ['obviously', 'simply', 'just', 'you should already know'],
        vocabulary_register: 'accessible, warm, jargon-explained-immediately',
      },
      confidence: { hedges_or_bold: 'balanced', contrarian: false, shares_failures: false },
      engagement_type: 'bookmarks',
      personality: {
        persona_archetype: 'patient teacher who makes the complex feel obvious — always rooting for the reader',
        core_beliefs: ['the best explanation uses the simplest analogy', 'if you can\'t explain it simply you don\'t understand it'],
        expressed_frustrations: ['gatekeeping knowledge', 'over-complicated explanations', 'assuming prior knowledge'],
        emotional_posture: 'warm, encouraging, genuinely happy when people understand',
        celebration_style: 'celebrates when followers report aha moments',
        content_philosophy: 'every tweet should leave the reader smarter than they were 30 seconds ago',
        audience_intent: 'curious people who want to learn without suffering',
        implicit_niche: 'technical concept simplification and mental models',
      },
      current_build: '', current_learning: '',
      opinions: ['the best explanation uses the simplest analogy', 'if you can\'t explain it simply you don\'t understand it'],
      blocklist: [], style_references: [], goal: 'make people smarter in 280 characters',
    },
  },
]


export async function getPersonas(): Promise<Persona[]> {
  const storage = chromeStorage()
  if (!storage) return []
  return new Promise((resolve) => {
    storage.get(['personas'], (result) => {
      resolve(result.personas || [])
    })
  })
}

export async function savePersona(
  p: Omit<Persona, 'id' | 'createdAt'>
): Promise<Persona> {
  const storage = chromeStorage()
  const persona: Persona = { ...p, id: crypto.randomUUID(), createdAt: Date.now() }
  if (!storage) return persona
  const existing = await getPersonas()
  const updated = [...existing, persona]
  return new Promise((resolve) => {
    storage.set({ personas: updated }, () => resolve(persona))
  })
}

export async function deletePersona(id: string): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  const existing = await getPersonas()
  const updated = existing.filter((p) => p.id !== id)
  return new Promise((resolve) => {
    storage.set({ personas: updated }, resolve)
  })
}

export async function getActivePersonaId(): Promise<string | null> {
  const storage = chromeStorage()
  if (!storage) return null
  return new Promise((resolve) => {
    storage.get(['activePersonaId'], (result) => {
      resolve(result.activePersonaId ?? null)
    })
  })
}

export async function setActivePersonaId(id: string | null): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  return new Promise((resolve) => {
    storage.set({ activePersonaId: id }, resolve)
  })
}

// ── Top tweet samples (few-shot examples for generation) ──────────────────────

export async function getTopTweetSamples(): Promise<TopTweetSample[]> {
  const storage = chromeStorage()
  if (!storage) return []
  return new Promise((resolve) => {
    storage.get(['topTweetSamples'], (result) => {
      resolve(result.topTweetSamples || [])
    })
  })
}

export async function saveTopTweetSamples(samples: TopTweetSample[]): Promise<void> {
  const storage = chromeStorage()
  if (!storage) return
  const top = samples.slice(0, 10) // keep top 10
  return new Promise((resolve) => {
    storage.set({ topTweetSamples: top }, resolve)
  })
}
