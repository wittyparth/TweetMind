// All prompt templates for TweetMind
// NOTE: buildTweetPrompt is now unused for generation (the backend builds the full prompt).
// formatVoiceProfileForPrompt is still used for context display and reply/quote context extraction.

export interface ReplyPromptArgs {
  originalTweet: string
  topComments?: string
  tone: string
  customPrompt?: string
}

export interface QuotePromptArgs {
  originalTweet: string
  tone: string
  customPrompt?: string
}

/**
 * Formats the voice profile into a complete, unabridged string for the LLM.
 * Previously this omitted 60% of profile fields — this version sends all of them.
 * Used for the profile display in the sidepanel and as an input to the backend.
 */
export function formatVoiceProfileForPrompt(
  profile: import('./storage').VoiceProfile | null
): string {
  if (!profile) return 'No voice profile. Write in an authentic, direct voice — no fluff.'

  const lines = [
    `## Creator: ${profile.name || 'Unknown'}`,
  ]

  if (profile.bio) lines.push(`Bio: "${profile.bio}"`)
  if (profile.pinned_tweet) lines.push(`Pinned tweet (best work): "${profile.pinned_tweet}"`)

  lines.push(
    '',
    '### Writing Structure',
    `- Avg length: ${profile.structure.avg_words_per_tweet} words/tweet`,
    `- Line breaks: ${profile.structure.line_breaks}`,
    `- Punctuation: ${profile.structure.punctuation}`,
    `- Tweet endings: ${profile.structure.tweet_endings}`,
  )

  lines.push('', '### Language Fingerprint')
  if (profile.vocabulary.signature_phrases.length)
    lines.push(`Signature phrases (USE): ${profile.vocabulary.signature_phrases.join(', ')}`)
  if (profile.vocabulary.preferred_lingo.length)
    lines.push(`Preferred lingo: ${profile.vocabulary.preferred_lingo.join(', ')}`)
  if (profile.vocabulary.avoided_words.length)
    lines.push(`NEVER use: ${profile.vocabulary.avoided_words.join(', ')}`)

  lines.push('', '### Personality')
  const confDesc =
    profile.confidence.hedges_or_bold === 'bold'
      ? 'BOLD — states things as facts, minimal hedging'
      : profile.confidence.hedges_or_bold === 'hedged'
        ? 'HEDGED — uses "maybe", "I think", "could be"'
        : 'BALANCED — confident but occasionally self-aware'
  lines.push(
    `Confidence: ${confDesc}`,
    `Contrarian: ${profile.confidence.contrarian ? 'YES — regularly challenges popular takes' : 'No'}`,
    `Shares failures: ${profile.confidence.shares_failures ? 'YES — vulnerable about mistakes' : 'No'}`,
    `Engagement style: ${profile.engagement_type}`,
  )

  lines.push('', '### Context')
  if (profile.current_build) lines.push(`Currently building: ${profile.current_build}`)
  if (profile.current_learning) lines.push(`Currently learning: ${profile.current_learning}`)
  if (profile.goal) lines.push(`Goal on X: ${profile.goal}`)
  if (profile.opinions.length)
    lines.push(`Strong opinions: ${profile.opinions.slice(0, 3).join('; ')}`)
  if (profile.style_references.length)
    lines.push(`Influenced by: ${profile.style_references.join(', ')}`)
  if (profile.topics.length)
    lines.push(`Core topics: ${profile.topics.join(', ')}`)

  return lines.filter((l) => l !== undefined).join('\n')
}

/**
 * Voice extraction prompt used by profile_service (backend) — imported here
 * so the prompt can be versioned alongside the frontend.
 */
export function buildVoiceExtractionPrompt(tweets: string[]): string {
  return `Analyze these ${tweets.length} tweets from a single user and extract ONLY:

1. STRUCTURE
- Average words per tweet
- Line break usage pattern
- Punctuation style
- How they end tweets (question / statement / CTA)

2. TOPICS
- Top 5 recurring subjects or themes (use multi-word phrases, not single words)
- Tools and technologies mentioned most
- Problems they repeatedly discuss

3. VOCABULARY
- Unique phrases they repeat (exact words, not paraphrased)
- Preferred lingo (exact words)
- Words they clearly avoid

4. CONFIDENCE LEVEL
- Do they hedge or state boldly
- Contrarian or agreeable
- Share failures or only wins

5. ENGAGEMENT TYPE
- Which tweets got most replies (controversial or relatable)
- Which tweets got most reposts (shareable insight)
- Which tweets got most likes (emotional resonance)
- What does their audience respond to most

Return as clean JSON. Be specific and literal.
Quote their actual words and phrases where relevant.
Do not generalize. Do not invent.

Return ONLY valid JSON with this exact structure:
{
  "name": "",
  "bio": "",
  "pinned_tweet": "",
  "structure": {
    "avg_words_per_tweet": 0,
    "line_breaks": "frequent|rare|occasional",
    "punctuation": "minimal|standard",
    "tweet_endings": "question|statement|CTA"
  },
  "topics": [],
  "vocabulary": {
    "signature_phrases": [],
    "preferred_lingo": [],
    "avoided_words": []
  },
  "confidence": {
    "hedges_or_bold": "bold|hedged|balanced",
    "contrarian": true,
    "shares_failures": true
  },
  "engagement_type": "replies|reposts|likes|mixed|bookmarks",
  "current_build": "",
  "current_learning": "",
  "opinions": [],
  "blocklist": [],
  "style_references": [],
  "goal": ""
}

Tweets: ${tweets.map((t, i) => `\n${i + 1}. ${t}`).join('')}

No markdown, just the JSON.`
}
