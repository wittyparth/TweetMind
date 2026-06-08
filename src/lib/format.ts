import type { VoiceProfile } from './storage'

export function formatAnalysisAsMarkdown(
  profile: VoiceProfile,
  sourceCount: number,
  source: 'backend' | 'local'
): string {
  const sourceLabel = source === 'backend' ? 'Backend AI (3-pass analysis)' : 'Local fallback analysis'
  const lines: string[] = [
    `### Voice Profile`,
    `Source: ${sourceLabel} · ${sourceCount} tweets analyzed`,
    '',
  ]

  // ── Pass 3: Persona ─────────────────────────────────────────────────────────
  const p = profile.personality
  if (p?.persona_archetype) {
    lines.push('### 🎭 Persona Archetype', p.persona_archetype, '')
  }

  // ── Pass 1: Writing Mechanics ───────────────────────────────────────────────
  lines.push('### ✍️ Writing Mechanics')
  lines.push(`- Avg length: **${profile.structure.avg_words_per_tweet} words/tweet**`)
  lines.push(`- Line breaks: ${profile.structure.line_breaks}`)
  lines.push(`- Punctuation: ${profile.structure.punctuation}`)
  lines.push(`- Closing style: ${profile.structure.tweet_endings}`)
  if (profile.structure.sentence_style) lines.push(`- Sentence style: ${profile.structure.sentence_style}`)
  if (profile.structure.paragraph_structure) lines.push(`- Paragraph structure: ${profile.structure.paragraph_structure}`)
  if (profile.structure.closing_move) lines.push(`- Closing move: ${profile.structure.closing_move}`)
  if (profile.structure.rhetorical_device) lines.push(`- Rhetorical device: ${profile.structure.rhetorical_device}`)
  lines.push('')

  if (profile.structure.hook_patterns.length > 0) {
    lines.push('### 🪝 Hook Patterns')
    profile.structure.hook_patterns.forEach((h) => lines.push(`- ${h}`))
    lines.push('')
  }

  if (profile.structure.verbatim_hooks.length > 0) {
    lines.push('### 💬 Verbatim Hook Openings')
    profile.structure.verbatim_hooks.forEach((h) => lines.push(`- "${h}"`))
    lines.push('')
  }

  // ── Pass 2: Vocabulary Fingerprint ─────────────────────────────────────────
  lines.push('### 🔤 Linguistic Fingerprint')
  if (profile.vocabulary?.vocabulary_register) {
    lines.push(`Register: ${profile.vocabulary.vocabulary_register}`, '')
  }
  if (profile.vocabulary?.actual_recurring_phrases?.length > 0) {
    lines.push('**Actual Recurring Phrases** (verbatim)')
    profile.vocabulary.actual_recurring_phrases.forEach((ph) => lines.push(`- "${ph}"`))
    lines.push('')
  }
  if (profile.vocabulary?.sentence_starters?.length > 0) {
    lines.push('**Sentence Starters**')
    profile.vocabulary.sentence_starters.forEach((s) => lines.push(`- "${s}"`))
    lines.push('')
  }
  if (profile.vocabulary?.power_words?.length > 0) {
    lines.push(`**Power Words:** ${profile.vocabulary.power_words.join(', ')}`, '')
  }
  if (profile.vocabulary?.filler_avoidance?.length > 0) {
    lines.push(`**Words They Avoid:** ${profile.vocabulary.filler_avoidance.join(', ')}`, '')
  }
  if (profile.vocabulary?.signature_phrases?.length > 0) {
    lines.push(`**Signature Phrases:** ${profile.vocabulary.signature_phrases.join(', ')}`, '')
  }

  // ── Pass 3: Personality & Worldview ────────────────────────────────────────
  if (p) {
    if (p.core_beliefs?.length > 0) {
      lines.push('### 💡 Core Beliefs')
      p.core_beliefs.forEach((b) => lines.push(`- ${b}`))
      lines.push('')
    }
    if (p.expressed_frustrations?.length > 0) {
      lines.push('### ⚡ What Frustrates Them')
      p.expressed_frustrations.forEach((f) => lines.push(`- ${f}`))
      lines.push('')
    }
    const metaLines: string[] = []
    if (p.emotional_posture) metaLines.push(`- Emotional posture: ${p.emotional_posture}`)
    if (p.celebration_style) metaLines.push(`- How they share wins: ${p.celebration_style}`)
    if (p.content_philosophy) metaLines.push(`- Content philosophy: ${p.content_philosophy}`)
    if (p.audience_intent) metaLines.push(`- Audience: ${p.audience_intent}`)
    if (p.implicit_niche) metaLines.push(`- True niche: ${p.implicit_niche}`)
    if (metaLines.length > 0) {
      lines.push('### 🎯 Personality')
      lines.push(...metaLines)
      lines.push('')
    }
  }

  // ── Topics & Goals ──────────────────────────────────────────────────────────
  if (profile.topics?.length > 0) {
    lines.push('### 📌 Top Topics')
    profile.topics.forEach((t) => lines.push(`- ${t}`))
    lines.push('')
  }

  if (profile.opinions?.length > 0) {
    lines.push('### 🗣 Strong Opinions')
    profile.opinions.forEach((o) => lines.push(`- ${o}`))
    lines.push('')
  }

  const metaFields: string[] = []
  if (profile.current_build) metaFields.push(`- Building: ${profile.current_build}`)
  if (profile.goal) metaFields.push(`- Goal: ${profile.goal}`)
  if (profile.confidence?.hedges_or_bold) metaFields.push(`- Confidence style: ${profile.confidence.hedges_or_bold}`)
  if (profile.confidence?.contrarian) metaFields.push(`- Contrarian: Yes`)
  if (profile.confidence?.shares_failures) metaFields.push(`- Shares failures: Yes`)
  if (metaFields.length > 0) {
    lines.push('### ⚙️ Context')
    lines.push(...metaFields)
    lines.push('')
  }

  lines.push('### Raw Profile JSON')
  lines.push('```json')
  lines.push(JSON.stringify(profile, null, 2))
  lines.push('```')

  return lines.join('\n')
}
