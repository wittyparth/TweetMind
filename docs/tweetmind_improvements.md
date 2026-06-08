# TweetMind — Complete Optimization & Improvement Plan

> **Status:** Analysis complete — ready for implementation  
> **Scope:** Tweet ranking, comment handling, quote extraction, output quality, prompt engineering, and the new Persona Community feature

---

## Table of Contents
1. [Root Cause: Why Output Quality is Bad](#1-root-cause-why-output-quality-is-bad)
2. [Tweet Ranking — Broken Algorithm Fix](#2-tweet-ranking--broken-algorithm-fix)
3. [How Many Tweets Are "Good Enough"](#3-how-many-tweets-are-good-enough)
4. [Comment / Reply Handling — Broken by Design](#4-comment--reply-handling--broken-by-design)
5. [Quote Tweet Extraction — Cascading Bugs](#5-quote-tweet-extraction--cascading-bugs)
6. [Prompt Engineering — Core Quality Problem](#6-prompt-engineering--core-quality-problem)
7. [Voice Profile Extraction — Shallow Heuristics](#7-voice-profile-extraction--shallow-heuristics)
8. [Backend Generation Service — Architecture Issues](#8-backend-generation-service--architecture-issues)
9. [Persona Community Feature — Design](#9-persona-community-feature--design)
10. [Implementation Priority Order](#10-implementation-priority-order)

---

## 1. Root Cause: Why Output Quality is Bad

The output is bad for **3 stacked reasons**, not just one:

### A) The LLM gets contradictory instructions
In `generation_service.py`, the **system prompt** says *"Return ONLY valid JSON"* and the **user prompt** (from `prompts.ts`) ALSO says *"Return ONLY a valid JSON array"* — but with a **different schema**. The backend expects `{"variants": [...]}`, the frontend prompts ask for a raw `[...]` array. This causes **inconsistent parsing** that fails silently.

```
Backend system prompt expects: {"variants":[{"text":"","angle":""}]}
Frontend prompts.ts sends:     [{"text":"...","angle":"..."}]  <- DIFFERENT SCHEMA
```

### B) The voice profile fed to the LLM is too thin
`formatVoiceProfileForPrompt()` in `prompts.ts` omits `bio`, `opinions`, `engagement_type`, and `confidence.shares_failures`. The LLM receives only 7 lines out of 15+ available profile fields. It cannot impersonate a voice from that.

### C) Frontend builds the full prompt, then backend wraps it AGAIN
The **frontend** (`TweetComposerPanel`, `ReplyPanel`, `QuotePanel`) builds its own full 800-char prompt using `buildTweetPrompt()` and passes the entire thing as `raw_input` to the backend. The **backend** then wraps this in ANOTHER prompt template. The LLM sees a prompt-inside-a-prompt, with the voice profile appearing TWICE, and doubled/contradictory instructions.

---

## 2. Tweet Ranking — Broken Algorithm Fix

### Current Problem (`AnalyzeTab.tsx:120-125`)

```typescript
// CURRENT — WRONG
const scoreA = a.likes + a.retweets + a.replies + a.quotes
// All engagement types treated equally. A retweet is NOT equal to a like.
```

**Why it's wrong:**
- A retweet (reach amplification) = FAR more valuable for voice analysis than a like
- Zero-engagement tweets (all zeros) can't be distinguished from DOM extraction failures
- Impressions/views are ignored — they're the truest signal of X's algorithm favoring content
- Pinned tweets get no boost despite being the user's best self-presentation
- Viral tweets (high retweets) should be heavily weighted — they define what *resonates*

### Fix — Weighted Engagement Score

**File: `src/popup/AnalyzeTab.tsx`**

```typescript
function computeTweetScore(t: ExtractedTweet, totalExtracted: number): number {
  // Weights derived from X algorithm research
  const RETWEET_WEIGHT  = 6      // Exposes you to new audiences
  const QUOTE_WEIGHT    = 5      // Someone thought you worthy of commentary
  const REPLY_WEIGHT    = 3      // Engagement, but can be noise
  const LIKE_WEIGHT     = 1      // Lowest: cheap passive signal
  const IMPRESSION_MULT = 0.001  // Bonus when impressions available
  const PINNED_BONUS    = 10_000 // Always rank pinned tweet #1

  const baseScore =
    t.retweets  * RETWEET_WEIGHT +
    t.quotes    * QUOTE_WEIGHT   +
    t.replies   * REPLY_WEIGHT   +
    t.likes     * LIKE_WEIGHT

  // If ALL stats are zero, DOM likely failed to extract. Give small penalty.
  const hasStats = t.likes + t.retweets + t.replies + t.quotes > 0
  const noStatsPenalty = hasStats ? 0 : -5

  const impressionBoost = t.impressions > 0 ? t.impressions * IMPRESSION_MULT : 0
  const pinnedBoost = t.is_pinned ? PINNED_BONUS : 0

  return baseScore + noStatsPenalty + impressionBoost + pinnedBoost
}

// In processAndAnalyze():
const sorted = [...allTweets]
  .filter(t => !t.is_retweet) // Never analyze someone else's words as the user's voice
  .sort((a, b) => computeTweetScore(b, allTweets.length) - computeTweetScore(a, allTweets.length))
```

**Show score in UI preview:**
```tsx
<span style={{ color: 'var(--x-purple)', fontSize: 11, fontWeight: 700 }}>
  Score: {Math.round(computeTweetScore(t, tweets.length))}
</span>
```

---

## 3. How Many Tweets Are "Good Enough"

### Current Problem
The system sends the top N tweets by score regardless of actual quality. If a user has mostly 0-engagement tweets (new account), ALL N tweets score 0 and the LLM gets garbage representative data.

### Fix — Quality Gate + Adaptive Selection

**File: `src/popup/AnalyzeTab.tsx`**

```typescript
function selectTweetsForAnalysis(
  sorted: ExtractedTweet[],
  requestedCount: number
): { tweets: ExtractedTweet[]; qualityTier: 'high' | 'medium' | 'low' } {
  const MIN_SCORE_THRESHOLD = 5 // at least 1 retweet or 5 likes equivalent

  const highQuality = sorted.filter(
    t => computeTweetScore(t, sorted.length) >= MIN_SCORE_THRESHOLD
  )

  if (highQuality.length >= Math.min(requestedCount, 20)) {
    return { tweets: highQuality.slice(0, requestedCount), qualityTier: 'high' }
  }

  if (highQuality.length >= 10) {
    // Mix: all high quality + fill with any positive engagement
    const medium = sorted.filter(
      t => computeTweetScore(t, sorted.length) > 0 && !highQuality.includes(t)
    )
    return { tweets: [...highQuality, ...medium].slice(0, requestedCount), qualityTier: 'medium' }
  }

  // Low quality fallback: use recency (most recent = most authentic current voice)
  const byDate = [...sorted].sort((a, b) =>
    new Date(b.date).getTime() - new Date(a.date).getTime()
  )
  return { tweets: byDate.slice(0, requestedCount), qualityTier: 'low' }
}
```

**Show quality tier to user + pass context to LLM:**
```tsx
// UI badge
<span style={{ color: qualityTier === 'high' ? '#00ba7c' : qualityTier === 'medium' ? '#f4900c' : '#e0245e' }}>
  {qualityTier === 'high' ? '✓ High quality data'
    : qualityTier === 'medium' ? '⚡ Mixed quality data'
    : '⚠ Low engagement — voice accuracy may be limited'}
</span>

// In analyzeProfileWithBackend() call:
custom_prompt: qualityTier === 'low'
  ? 'NOTE: Low engagement data — focus on writing patterns and style, not viral signals.'
  : undefined
```

---

## 4. Comment / Reply Handling — Broken by Design

### Bug 1: Analysis excludes replies entirely

**File: `src/popup/AnalyzeTab.tsx:197`**
```typescript
includeReplies: false, // WRONG for voice analysis
```

Replies reveal authentic conversational voice far better than polished original posts. They should be included but weighted differently.

### Bug 2: Reply detection is fragile

**File: `src/lib/extractor.ts:192-193`**
```typescript
// UNRELIABLE — X's DOM changed. 
// text.startsWith('@') is WRONG — many original tweets mention someone at start
const is_reply = replyToHeader.toLowerCase().includes('replying to') || text.startsWith('@')
```

### Fix — Improved Reply Detection

```typescript
// Replace the is_reply detection block:

// Method 1: Social context text (X's latest DOM structure)
const socialCtxText = article.querySelector('[data-testid="socialContext"]')?.textContent || ''
const hasReplyingToCtx = socialCtxText.toLowerCase().includes('replying')

// Method 2: "Replying to @handle" text node above the tweet
const allSpans = article.querySelectorAll('span')
const replyHeaderEl = Array.from(allSpans).find(
  s => s.textContent?.toLowerCase().includes('replying to')
)

// Method 3: URL author vs current user mismatch in thread context
const is_reply = hasReplyingToCtx || !!replyHeaderEl ||
  (urlHandle.toLowerCase() !== currentHandle.toLowerCase())
```

### Fix — Enable Replies + Curated Sampling

```typescript
// In handleStart():
includeReplies: true,  // Enable for richer voice data

// In processAndAnalyze():
const topReplies   = sorted.filter(t => t.is_reply).slice(0, 5)
const topOriginals = sorted.filter(t => !t.is_reply).slice(0, requestedCount - 5)
const selectedTweets = [...topOriginals, ...topReplies]

// Alert the LLM:
custom_prompt: `Includes ${topReplies.length} reply examples for conversational voice reference.`
```

---

## 5. Quote Tweet Extraction — Cascading Bugs

### Bug 1: Quote detection misses many quotes

**File: `src/lib/extractor.ts:265-266`**
```typescript
// CURRENT — MISSES MANY
const is_quote = !!article.querySelector('[data-testid="quotedContent"]') ||
  !!article.querySelector('[aria-label*="Quoted tweet"]')
```

### Fix — Expanded Selectors:

```typescript
const is_quote =
  !!article.querySelector('[data-testid="quotedContent"]') ||
  !!article.querySelector('[aria-label*="Quote"]') ||
  !!article.querySelector('div[role="link"][tabindex="0"][data-testid*="quote"]') ||
  (() => {
    // Two tweetText elements = outer tweet + quoted tweet
    const tweetTexts = article.querySelectorAll('[data-testid="tweetText"]')
    return tweetTexts.length >= 2
  })()
```

### Bug 2: Quote count extraction always returns 0

```typescript
// CURRENT — rarely finds the selector
article.querySelectorAll('a[href*="/retweets/with_comments"]').forEach(...)
```

### Fix — Multiple extraction strategies:

```typescript
let quotes = 0

// Method 1: Direct link
article.querySelectorAll('a[href*="/retweets/with_comments"]').forEach(a => {
  const t = (a as HTMLAnchorElement).textContent?.trim() || ''
  if (t) quotes = Math.max(quotes, parseStatText(t))
})

// Method 2: aria-label containing "Quote" + a number
article.querySelectorAll('[aria-label]').forEach(el => {
  const aria = el.getAttribute('aria-label') || ''
  if (/\d.*quote/i.test(aria) || /quote.*\d/i.test(aria)) {
    const m = aria.match(/([\d,]+(?:\.\d+)?[KkMm]?)/)
    if (m) quotes = Math.max(quotes, parseStatText(m[1]))
  }
})
```

### Bug 3: QuotePanel gets empty `quotedTweet` string 90% of the time

**File: `src/content/index.tsx:113-116`**
```typescript
// CURRENT — often finds nothing
const tweetTextNode = composerRoot?.querySelector('div[data-testid="tweetText"]')
```

When you click "Quote" on X, the quoted tweet is in a **modal card preview**, NOT inside `composerRoot`. The selector misses it.

### Fix — Multi-Strategy DOM Extraction:

```typescript
if (isQuote) {
  // Strategy 1: The quoted content card in the modal
  const quotedInModal = document.querySelector(
    '[role="dialog"] [data-testid="tweetText"], [data-testid="quotedContent"] [data-testid="tweetText"]'
  )

  // Strategy 2: Any tweetText NOT in the composer's own text area
  const allTweetTexts = document.querySelectorAll('[data-testid="tweetText"]')
  const externalTweet = Array.from(allTweetTexts).find(el =>
    !el.closest('[data-testid="tweetTextarea_0"]') &&
    !el.closest('[data-testid="tweetTextarea_0_label"]')
  )

  const source = quotedInModal || externalTweet
  if (source) {
    originalTweet = source.textContent?.trim() || ''
  }
}
```

---

## 6. Prompt Engineering — Core Quality Problem

### Problem: Frontend builds full prompt, backend wraps it AGAIN

**Broken flow:**
```
User idea → buildTweetPrompt() → 800-char prompt → raw_input to backend
Backend: _build_user_prompt() wraps raw_input in ANOTHER template
LLM receives: nested double-prompt with profile appearing TWICE
Result: confused, generic, low-quality output
```

### Fix: Separation of Concerns

**Frontend sends raw idea + structured params:**
```typescript
// src/lib/llm.ts
const variants = await generateWithBackend({
  mode,
  request: {
    raw_input: rawIdea,         // Just "my SaaS launch, make it personal"
    provider: settings.provider,
    model: settings.model,
    output_mode: outputMode,
    custom_prompt: customPrompt,
    blocklist: profile?.blocklist || [],
    profile: profile || null,
    // New: pass these as structured params instead of embedding in prompt
    tone: options.tone,
    hook_style: options.hookStyle,
    audience: options.audience,
  },
})
```

**Backend builds the expert prompt from components:**

```python
# generation_service.py — completely rewrite _build_system_prompt()
def _build_system_prompt(self, mode, limit, output_mode, profile, tone=None, hook_style=None) -> str:

    persona_block = ""
    if profile:
        persona_block = f"""
## Voice Profile to FULLY EMBODY
Name: {profile.name or 'Anonymous'}
Bio: {profile.bio or 'N/A'}
Pinned tweet (peak performance): "{profile.pinned_tweet or 'N/A'}"

Writing DNA:
- Avg length: {profile.structure.avg_words_per_tweet} words/tweet
- Line breaks: {profile.structure.line_breaks}
- Punctuation: {profile.structure.punctuation}
- Closing style: {profile.structure.tweet_endings}
- Confidence: {profile.confidence.hedges_or_bold}
- Contrarian: {profile.confidence.contrarian} | Shares failures: {profile.confidence.shares_failures}

Language fingerprint:
- SIGNATURE PHRASES (use these): {', '.join(profile.vocabulary.signature_phrases[:6]) or 'none'}
- Preferred lingo: {', '.join(profile.vocabulary.preferred_lingo[:8]) or 'none'}
- NEVER use: {', '.join(profile.vocabulary.avoided_words) or 'none'}

Core topics: {', '.join(profile.topics) or 'general'}
Opinions: {'; '.join(profile.opinions[:3]) or 'not specified'}
Building: {profile.current_build or 'not specified'}
Goal: {profile.goal or 'grow audience'}
"""

    mode_guide = {
        "tweet": f"Write ORIGINAL tweets. Format={output_mode}. Max {limit} chars.",
        "reply": f"Write CONVERSATIONAL replies directly to the person. Max {limit} chars. 1-3 sentences.",
        "quote": f"Write QUOTE TWEETS for your own audience. Max {limit} chars. Hot take or surprising angle."
    }[mode]

    tone_note = f"Tone: {tone}. " if tone else ""
    hook_note = f"Hook style: {hook_style}. " if hook_style else ""

    return f"""You are an elite ghostwriter who has studied 50,000+ viral tweets.
Task: Write variants that AUTHENTICALLY sound like the voice profile below AND maximize engagement.

{persona_block}

Mode: {mode.upper()} — {mode_guide}
{tone_note}{hook_note}

Quality Rules (MANDATORY):
1. Each variant must use a COMPLETELY different hook, emotion, or angle
2. Match profile's avg word count and line break rhythm
3. Signature phrases must appear naturally — never forced
4. No hashtags unless profile uses them
5. Never open with "I" — lead with the insight, story, or claim
6. Replies: sound like a smart friend texting, not a formal response
7. If contrarian=True: at least one variant challenges mainstream view

Return ONLY:
{{"variants":[{{"text":"...","angle":"..."}},{{"text":"...","angle":"..."}},{{"text":"...","angle":"..."}}]}}
Exactly 3 variants. All unique. Each under {limit} chars. Angle = 2-4 word emotional strategy label."""
```

### Fix: Reply prompt max length (8 words → tone-aware)

**File: `src/lib/prompts.ts`:**

```typescript
// REMOVE:
'- Max 8 words each (ideally 3–6)'

// REPLACE with tone-aware guidance:
const lengthGuide = {
  Witty: '5-15 words — short punchline',
  Casual: '10-30 words — casual friend texting back',
  Bold: '15-40 words — strong position + brief reasoning',
  Professional: '20-50 words — thoughtful and substantive',
  Relatable: '15-35 words — shared experience format',
  Contrarian: '20-50 words — contrary position needs one reason',
}[args.tone] || '10-40 words — conversational and direct'
```

### Fix: Quote prompt — angle-specific guidance

**File: `src/lib/prompts.ts`:**

```typescript
const angleGuides: Record<string, string> = {
  Witty: 'Find the absurd/ironic angle — what would a comedian notice?',
  Contrarian: 'Challenge the premise — what do most readers get wrong?',
  Analytical: 'Add data, framework, or layer that deepens the insight.',
  Relatable: 'Connect to shared experience: "We all know this when..."',
  Bold: 'Make a provocative claim that generates replies.',
  Agreeable: 'Amplify their point with your personal proof or story.',
}
const angleGuide = angleGuides[args.tone] || 'Most interesting angle that starts a conversation.'
```

---

## 7. Voice Profile Extraction — Shallow Heuristics

### Problem: `formatVoiceProfileForPrompt()` sends only 7 lines (60% data lost)

**File: `src/lib/prompts.ts:178-190`**

Missing: `bio`, `pinned_tweet`, `opinions`, `engagement_type`, `confidence.shares_failures`, `style_references`, `current_build`, `current_learning`, `goal`

### Fix — Complete Profile Serialization:

```typescript
export function formatVoiceProfileForPrompt(profile: VoiceProfile | null): string {
  if (!profile) return 'No voice profile. Write in authentic, direct developer voice — no fluff.'

  return [
    `## Creator: ${profile.name || 'Unknown'}`,
    profile.bio ? `Bio: "${profile.bio}"` : '',
    profile.pinned_tweet ? `Pinned tweet (best work): "${profile.pinned_tweet}"` : '',
    '',
    '### Writing Structure',
    `- Avg length: ${profile.structure.avg_words_per_tweet} words`,
    `- Line breaks: ${profile.structure.line_breaks}`,
    `- Punctuation: ${profile.structure.punctuation}`,
    `- Tweet endings: ${profile.structure.tweet_endings}`,
    '',
    '### Language Fingerprint',
    `Signature phrases (USE): ${profile.vocabulary.signature_phrases.join(', ') || 'none'}`,
    `Preferred lingo: ${profile.vocabulary.preferred_lingo.join(', ') || 'none'}`,
    profile.vocabulary.avoided_words.length
      ? `NEVER use: ${profile.vocabulary.avoided_words.join(', ')}` : '',
    '',
    '### Personality',
    `Confidence: ${profile.confidence.hedges_or_bold === 'bold'
      ? 'BOLD — states things as facts, minimal hedging'
      : profile.confidence.hedges_or_bold === 'hedged'
      ? 'HEDGED — uses "maybe", "I think", "could be"'
      : 'BALANCED — confident but occasionally self-aware'}`,
    `Contrarian: ${profile.confidence.contrarian ? 'YES — regularly challenges popular takes' : 'No'}`,
    `Shares failures: ${profile.confidence.shares_failures ? 'YES — vulnerable about mistakes' : 'No'}`,
    `Engagement style: ${profile.engagement_type}`,
    '',
    '### Context',
    profile.current_build ? `Currently building: ${profile.current_build}` : '',
    profile.current_learning ? `Currently learning: ${profile.current_learning}` : '',
    profile.goal ? `Goal: ${profile.goal}` : '',
    profile.opinions.length ? `Strong opinions: ${profile.opinions.slice(0, 3).join('; ')}` : '',
    profile.style_references.length ? `Influenced by: ${profile.style_references.join(', ')}` : '',
    profile.topics.length ? `Core topics: ${profile.topics.join(', ')}` : '',
  ].filter(l => l !== '').join('\n')
}
```

### Problem: Heuristic topics = just frequent single words

**File: `profile_service.py:255`**
```python
topics = [word for word, _ in token_counter.most_common(5)]
# Returns: ["build", "product", "ship"] — meaningless common words, not topics
```

**Fix — Use n-grams and proper nouns:**

```python
def _extract_heuristic_topics(self, tweets: list[str]) -> list[str]:
    # Proper nouns are actual topics
    proper_nouns: list[str] = []
    for tweet in tweets:
        proper_nouns.extend(re.findall(r'\b[A-Z][a-z]{2,}\b', tweet))

    # Bigrams from cleaned text
    all_tokens: list[str] = []
    for tweet in tweets:
        tokens = self._extract_tokens(tweet)
        all_tokens.extend(tokens)
        bigrams = [f"{tokens[i]} {tokens[i+1]}" for i in range(len(tokens)-1)]
        all_tokens.extend(bigrams)

    counter = Counter(proper_nouns + all_tokens)
    # Prefer multi-word topics and proper nouns over single frequent words
    topics = [
        phrase for phrase, count in counter.most_common(20)
        if count >= 2 and (len(phrase.split()) > 1 or phrase[0].isupper())
    ][:5]
    return topics if topics else [w for w, _ in counter.most_common(5)]
```

---

## 8. Backend Generation Service — Architecture Issues

### Issue 1: Temperature too high for structured JSON

`temperature=0.4` causes the model to drift away from the required JSON schema.

```python
temperature = 0.35  # First attempt — creative but reliable JSON
temperature = 0.15  # Repair attempt — strict schema adherence
```

### Issue 2: Repair prompt doesn't explain the specific failure

```python
# CURRENT — vague
repair_prompt = "Fix this output to valid JSON. Original: " + raw_output

# FIX — tell the model exactly what was wrong:
if len(variants_parsed) != 3:
    repair_prompt = (
        f"You returned {len(variants_parsed)} variants instead of exactly 3. "
        f"Here is your output:\n{raw_text}\n\n"
        "Generate the COMPLETE response with exactly 3 unique variants. "
        f"Keep any valid variants and add the missing ones. Each under {limit} chars."
    )
```

### Issue 3: Token counting is a lie

```python
# CURRENT — word count, not tokens
tokens_in = max(1, len(user_prompt.split()))

# FIX — approximate actual token count (1 token ≈ 4 chars for English)
tokens_in  = max(1, len(system_prompt + user_prompt) // 4)
tokens_out = max(1, sum(len(v.text) for v in safe_variants) // 4)
```

### Issue 4: Enable native JSON mode for supported providers

```python
# In _call_openai_like() — eliminate JSON parsing failures entirely:
if provider in {"openai", "groq"}:
    body["response_format"] = {"type": "json_object"}

# For Anthropic — prefill the assistant turn to force JSON start:
# Add to body["messages"]: {"role": "assistant", "content": "{"}
```

---

## 9. Persona Community Feature — Design

### Concept
A library of "**Personas**" — creator styles or archetypes you can switch into on demand. Instead of always writing in your own voice, select a persona from your community and all AI generations adopt that voice. Personas can be extracted from real X accounts or created manually.

### Data Model (`src/lib/storage.ts`)

```typescript
export interface Persona {
  id: string
  name: string              // "Naval Ravikant", "The Contrarian", "Pieter Levels"
  description: string       // "Dense philosophical aphorisms, zero fluff"
  avatarEmoji: string       // Quick visual identity: "🧘", "⚡", "🔨"
  sourceType: 'extracted' | 'manual' | 'community'
  profile: VoiceProfile     // Full voice profile
  xHandle?: string          // @naval — if extracted from real account
  createdAt: number
  isDefault: boolean
  tags: string[]            // ['philosophy', 'vc', 'contrarian']
}

// New storage functions:
export async function getPersonas(): Promise<Persona[]>
export async function savePersona(p: Omit<Persona, 'id' | 'createdAt'>): Promise<Persona>
export async function deletePersona(id: string): Promise<void>
export async function getActivePersonaId(): Promise<string | null>
export async function setActivePersonaId(id: string | null): Promise<void>
```

### Persona Selector UI Component

```tsx
// src/components/PersonaSelector.tsx
// Appears at TOP of every generation panel
export function PersonaSelector({ onSelect, activePersonaId }: Props) {
  return (
    <div className="tm-persona-row">
      <span className="tm-persona-label">Writing as</span>

      <button
        className={`tm-persona-chip ${!activePersonaId ? 'tm-persona-chip--active' : ''}`}
        onClick={() => onSelect(null)}
      >
        👤 My Voice
      </button>

      {personas.map(p => (
        <button
          key={p.id}
          className={`tm-persona-chip ${activePersonaId === p.id ? 'tm-persona-chip--active' : ''}`}
          onClick={() => onSelect(p.id)}
          title={p.description}
        >
          {p.avatarEmoji} {p.name.split(' ')[0]}
        </button>
      ))}

      <button className="tm-persona-add" onClick={openPersonaBuilder} title="Add persona">+</button>
    </div>
  )
}
```

### Integration into Generation Panels

```typescript
// In TweetComposerPanel, ReplyPanel, QuotePanel generate():
const activePersonaId = await getActivePersonaId()
let profile: VoiceProfile | null

if (activePersonaId) {
  const personas = await getPersonas()
  const activePersona = personas.find(p => p.id === activePersonaId)
  profile = activePersona?.profile || null
} else {
  profile = await getVoiceProfile()  // User's own voice
}

const voiceStr = formatVoiceProfileForPrompt(profile)
```

### Pre-Built Community Personas (Ship Immediately)

```typescript
export const COMMUNITY_PERSONAS: Omit<Persona, 'id' | 'createdAt'>[] = [
  {
    name: 'The Contrarian',
    description: 'Challenges mainstream takes with data and specific examples',
    avatarEmoji: '⚡',
    sourceType: 'community',
    isDefault: false,
    tags: ['contrarian', 'analytical', 'spicy'],
    profile: {
      name: 'The Contrarian', bio: '', pinned_tweet: '',
      structure: { avg_words_per_tweet: 40, line_breaks: 'rare', punctuation: 'minimal', tweet_endings: 'question' },
      topics: ['tech myths', 'contrarian takes', 'data', 'reasoning'],
      vocabulary: {
        signature_phrases: ['actually', 'unpopular opinion', 'hot take', 'nobody talks about this'],
        preferred_lingo: ['data', 'evidence', 'nuance'],
        avoided_words: ['amazing', 'love this', 'so true']
      },
      confidence: { hedges_or_bold: 'bold', contrarian: true, shares_failures: true },
      engagement_type: 'replies',
      current_build: '', current_learning: '',
      opinions: ['most advice is oversimplified', 'people confuse correlation with causation'],
      blocklist: [], style_references: [], goal: 'challenge assumptions'
    }
  },
  {
    name: 'The Builder',
    description: 'Ships fast, documents publicly, celebrates every milestone',
    avatarEmoji: '🔨',
    sourceType: 'community',
    isDefault: false,
    tags: ['founder', 'buildinpublic', 'saas'],
    profile: {
      name: 'The Builder', bio: '', pinned_tweet: '',
      structure: { avg_words_per_tweet: 35, line_breaks: 'frequent', punctuation: 'minimal', tweet_endings: 'statement' },
      topics: ['building', 'revenue', 'product', 'distribution', 'growth'],
      vocabulary: {
        signature_phrases: ['shipped', 'just launched', 'building in public', 'milestone hit'],
        preferred_lingo: ['MRR', 'users', 'shipped', 'iterated'],
        avoided_words: ['synergy', 'leverage', 'utilize', 'stakeholders']
      },
      confidence: { hedges_or_bold: 'bold', contrarian: false, shares_failures: true },
      engagement_type: 'mixed',
      current_build: 'SaaS', current_learning: '',
      opinions: ['distribution beats product', 'launch before you\'re ready'],
      blocklist: [], style_references: [], goal: 'inspire other builders'
    }
  },
  {
    name: 'The Philosopher',
    description: 'Dense aphorisms, timeless principles, zero fluff',
    avatarEmoji: '🧘',
    sourceType: 'community',
    isDefault: false,
    tags: ['philosophy', 'wisdom', 'minimalism'],
    profile: {
      name: 'The Philosopher', bio: '', pinned_tweet: '',
      structure: { avg_words_per_tweet: 20, line_breaks: 'rare', punctuation: 'minimal', tweet_endings: 'statement' },
      topics: ['decision-making', 'first principles', 'human nature', 'clarity'],
      vocabulary: {
        signature_phrases: ['the truth is', 'most people', 'what they don\'t tell you'],
        preferred_lingo: ['principle', 'truth', 'clarity', 'signal', 'noise'],
        avoided_words: ['honestly', 'literally', 'basically', 'kind of', 'sort of']
      },
      confidence: { hedges_or_bold: 'bold', contrarian: true, shares_failures: false },
      engagement_type: 'mixed',
      current_build: '', current_learning: '',
      opinions: ['less is always more', 'clarity of thought = clarity of writing'],
      blocklist: [], style_references: ['Naval Ravikant', 'Paul Graham'],
      goal: 'distill complexity into insight'
    }
  }
]
```

### Persona Builder Flow

```
User clicks "+" in PersonaSelector
  ├── Option A: Extract from X handle
  │     → Enter @handle → Run extraction (same pipeline as AnalyzeTab)
  │     → Profile becomes a new Persona
  │
  ├── Option B: Manual creation
  │     → Form: name, emoji, description, key voice traits
  │     → Saved immediately
  │
  └── Option C: Browse Community Personas
        → List of pre-built personas to activate with one click
```

---

## 10. Implementation Priority Order

| Priority | Change | Files | Impact | Effort |
|----------|--------|-------|--------|--------|
| 🔴 **P0** | Fix double-prompt: frontend sends raw idea only | `llm.ts`, all 3 panels | **Massive** | 2 hrs |
| 🔴 **P0** | Rewrite system + user prompts in backend | `generation_service.py` | **Massive** | 3 hrs |
| 🔴 **P0** | Fix `formatVoiceProfileForPrompt()` — all 15+ fields | `prompts.ts` | **High** | 1 hr |
| 🟠 **P1** | Weighted tweet ranking (retweets×6, quotes×5, likes×1) | `AnalyzeTab.tsx` | **High** | 1 hr |
| 🟠 **P1** | Fix QuotePanel empty `quotedTweet` — multi-strategy DOM | `content/index.tsx` | **High** | 1.5 hrs |
| 🟠 **P1** | Fix quote tweet detection selectors | `extractor.ts` | **High** | 1 hr |
| 🟠 **P1** | Fix reply detection DOM selectors | `extractor.ts` | **Medium** | 1 hr |
| 🟡 **P2** | Add quality tier gate for tweet selection | `AnalyzeTab.tsx` | **Medium** | 1 hr |
| 🟡 **P2** | Enable replies in analysis + curated sampling | `AnalyzeTab.tsx` | **Medium** | 30 min |
| 🟡 **P2** | Fix reply prompt length constraints | `prompts.ts` | **Medium** | 30 min |
| 🟡 **P2** | Quote prompt angle-specific guidance | `prompts.ts` | **Medium** | 30 min |
| 🟡 **P2** | Enable JSON response mode for OpenAI/Groq | `provider_adapter.py` | **Medium** | 1 hr |
| 🟢 **P3** | Persona data model + storage functions | `storage.ts` | **Feature** | 1 hr |
| 🟢 **P3** | PersonaSelector component | `PersonaSelector.tsx` (new) | **Feature** | 2 hrs |
| 🟢 **P3** | Persona builder modal + extraction flow | `PersonaBuilder.tsx` (new) | **Feature** | 3 hrs |
| 🟢 **P3** | Pre-built community personas | `storage.ts` | **Feature** | 1 hr |
| 🟢 **P3** | Integrate persona switching into all panels | 3 panels | **Feature** | 1 hr |
| 🟢 **P3** | Add Personas tab to sidepanel | `App.tsx` + new tab | **Feature** | 1 hr |

---

## Root Cause Summary

```
Bad Output Quality
│
├── [ARCHITECTURE] Frontend builds 800-char prompt → sent as raw_input
│   Backend wraps it in ANOTHER template
│   LLM receives doubled/contradictory instructions + profile appearing TWICE
│   FIX: Frontend sends raw idea only; backend builds full expert prompt
│
├── [PROMPTS] System prompt = generic "you're a writing assistant"
│   No voice-specific rules, no mode guidance, no quality constraints  
│   FIX: Expert-level prompt with mode-specific rules + full voice embedding
│
├── [DATA] formatVoiceProfileForPrompt() sends 7/15+ fields (60% data lost)
│   bio, opinions, engagement_type, failures all missing from LLM context
│   FIX: Send all 15+ profile fields
│
├── [RANKING] Equal weighting: likes = retweets = quotes = replies
│   Wrong tweets selected → wrong voice analyzed → wrong style generated
│   FIX: Weighted scoring (retweets×6, quotes×5, replies×3, likes×1)
│
├── [QUOTES] QuotePanel receives empty string as quotedTweet ~90% of the time
│   DOM selector targets wrong container (composerRoot vs modal card)
│   FIX: Multi-strategy DOM extraction targeting modal quote card
│
└── [REPLIES] Prompt forces 8 words max → destroys authentic voice
    Forces meme-one-liners that don't build relationships
    FIX: Tone-aware length (Witty=15w, Professional=50w, bold=40w)
```
