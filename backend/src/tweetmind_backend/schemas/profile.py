from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

LineBreakStyle = Literal["frequent", "occasional", "rare"]
PunctuationStyle = Literal["minimal", "moderate", "heavy"]
TweetEndingStyle = Literal["statement", "question", "cta", "mixed"]
ConfidenceStyle = Literal["hedged", "balanced", "bold"]
EngagementType = Literal["replies", "quotes", "threads", "polls", "mixed", "bookmarks"]


class VoiceStructure(BaseModel):
    avg_words_per_tweet: int = Field(ge=0, default=0)
    line_breaks: LineBreakStyle = "occasional"
    punctuation: PunctuationStyle = "minimal"
    tweet_endings: TweetEndingStyle = "statement"
    # NEW — mechanics of how they physically write
    hook_patterns: list[str] = Field(default_factory=list)
    """e.g. ['leads with a number', 'contradiction opener', 'result-first']"""
    verbatim_hooks: list[str] = Field(default_factory=list)
    """Actual first 5–8 words from their best-performing tweet opens"""
    sentence_style: str = ""
    """e.g. 'short punchy sentences, rarely over 12 words'"""
    paragraph_structure: str = ""
    """e.g. '1–3 line blocks with breathing room between thoughts'"""
    closing_move: str = ""
    """e.g. 'ends with a rhetorical question or a single-line lesson'"""
    rhetorical_device: str = ""
    """e.g. 'before/after contrast', 'list then twist', 'anti-hype'"""


class VoiceVocabulary(BaseModel):
    signature_phrases: list[str] = Field(default_factory=list, max_length=10)
    preferred_lingo: list[str] = Field(default_factory=list, max_length=15)
    avoided_words: list[str] = Field(default_factory=list)
    # NEW — true linguistic fingerprint
    actual_recurring_phrases: list[str] = Field(default_factory=list)
    """VERBATIM multi-word phrases they actually repeat, not just frequent single words"""
    sentence_starters: list[str] = Field(default_factory=list)
    """How they actually begin sentences/tweets, e.g. ['After X months', 'Here\\'s what']"""
    power_words: list[str] = Field(default_factory=list)
    """Their go-to strong/charged words, e.g. ['shipped', 'honest', 'finally']"""
    filler_avoidance: list[str] = Field(default_factory=list)
    """Words they conspicuously never use, e.g. ['basically', 'very', 'actually']"""
    vocabulary_register: str = ""
    """Overall register, e.g. 'casual-technical hybrid — explains jargon in plain language'"""


class VoiceConfidence(BaseModel):
    hedges_or_bold: ConfidenceStyle = "balanced"
    contrarian: bool = False
    shares_failures: bool = False


class VoicePersonality(BaseModel):
    """Worldview, beliefs, and persona archetype — extracted in Pass 3."""
    persona_archetype: str = ""
    """One-sentence who-they-are, e.g. 'indie builder who ships fast and values honesty over hype'"""
    core_beliefs: list[str] = Field(default_factory=list)
    """What they stand for — only from direct tweet evidence"""
    expressed_frustrations: list[str] = Field(default_factory=list)
    """What angers or frustrates them — from tweet evidence"""
    emotional_posture: str = ""
    """e.g. 'quietly confident', 'energetically optimistic', 'skeptical but fair'"""
    celebration_style: str = ""
    """How they share wins: 'milestones with context', 'raw numbers then lesson'"""
    content_philosophy: str = ""
    """Their meta-approach: e.g. 'transparency over polish', 'teach by showing not telling'"""
    audience_intent: str = ""
    """Who they're writing for: e.g. 'other indie builders and early-stage founders'"""
    implicit_niche: str = ""
    """Their true niche, often more specific than their stated topics"""


class VoiceProfile(BaseModel):
    # ── Identity ──────────────────────────────────────────────────────────────
    name: str = ""
    bio: str = ""
    pinned_tweet: str = ""

    # ── Writing Structure (Pass 1) ────────────────────────────────────────────
    structure: VoiceStructure = Field(default_factory=VoiceStructure)

    # ── Topics & Context ──────────────────────────────────────────────────────
    topics: list[str] = Field(default_factory=list, max_length=8)

    # ── Vocabulary (Pass 2) ───────────────────────────────────────────────────
    vocabulary: VoiceVocabulary = Field(default_factory=VoiceVocabulary)

    # ── Confidence & Engagement ───────────────────────────────────────────────
    confidence: VoiceConfidence = Field(default_factory=VoiceConfidence)
    engagement_type: EngagementType = "mixed"

    # ── Personality & Worldview (Pass 3) ──────────────────────────────────────
    personality: VoicePersonality = Field(default_factory=VoicePersonality)

    # ── Goals & Context ───────────────────────────────────────────────────────
    current_build: str = ""
    current_learning: str = ""
    opinions: list[str] = Field(default_factory=list)
    blocklist: list[str] = Field(default_factory=list)
    style_references: list[str] = Field(default_factory=list)
    goal: str = ""


class TweetSample(BaseModel):
    id: str | None = None
    text: str = Field(min_length=1, max_length=2000)


class ProfileAnalyzeRequest(BaseModel):
    name: str | None = ""
    bio: str | None = ""
    pinned_tweet: str | None = ""
    tweets: list[TweetSample] = Field(min_length=1)
    analysis_tweet_count: int = Field(default=50, ge=1, le=200)
    custom_prompt: str | None = Field(default=None, max_length=4000)
    provider: str | None = None
    model: str | None = None


class ManualProfileUpdateRequest(BaseModel):
    name: str | None = None
    bio: str | None = None
    current_build: str | None = None
    current_learning: str | None = None
    goal: str | None = None
    style_references: list[str] | None = None


class ProfileResponse(BaseModel):
    profile: VoiceProfile
    source_tweet_count: int = 0
    updated_at: datetime | None = None