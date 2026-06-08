from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime, timezone
from typing import Any

from tweetmind_backend.schemas.keys import ProviderName
from tweetmind_backend.schemas.profile import (
    ManualProfileUpdateRequest,
    ProfileAnalyzeRequest,
    ProfileResponse,
    VoiceConfidence,
    VoicePersonality,
    VoiceProfile,
    VoiceStructure,
    VoiceVocabulary,
)
from tweetmind_backend.infra.supabase_store import supabase_store
from tweetmind_backend.services.provider_adapter import ProviderAdapterError, provider_adapter

# ── URL / noise patterns ───────────────────────────────────────────────────────
_URL_PATTERN = re.compile(r"https?://\S+|t\.co/\S+", re.IGNORECASE)
_MENTION_LEAD = re.compile(r"^@\w+\s*", re.MULTILINE)


# ── One-shot reference example injected into every pass prompt ─────────────────
# Shows the LLM what "good" looks like for a different creator so it doesn't
# pattern-match the schema and fill in generic values.
_ONESHOT_EXAMPLE = """
EXAMPLE OUTPUT (for a different creator @levelsio — do NOT copy this, it's just the format):

Pass 1 — Structural:
{
  "avg_words_per_tweet": 28,
  "line_breaks": "occasional",
  "punctuation": "minimal",
  "tweet_endings": "statement",
  "hook_patterns": ["leads with a revenue milestone", "contradiction opener", "result-first then method"],
  "verbatim_hooks": ["Profitable from day 1.", "Nobody tells you this:", "12 products, 2 hit."],
  "sentence_style": "extremely short declarative sentences, rarely more than 8 words each",
  "paragraph_structure": "single-line drops, each line its own thought",
  "closing_move": "ends with the raw lesson or a single blunt takeaway",
  "rhetorical_device": "before/after contrast, lists of failures then the one thing that worked"
}

Pass 2 — Vocabulary:
{
  "actual_recurring_phrases": ["make something people want", "no VC", "profitable from day 1", "12 startups in 12 months"],
  "sentence_starters": ["I just", "After", "Most people", "Here's what nobody tells you:"],
  "power_words": ["profitable", "shipped", "solo", "real", "actual"],
  "filler_avoidance": ["very", "basically", "kind of", "sort of", "honestly"],
  "vocabulary_register": "blunt, numbers-first, zero corporate language",
  "signature_phrases": ["make something people want", "no VC", "nomad"],
  "preferred_lingo": ["MRR", "ARR", "shipped", "live", "solo"],
  "avoided_words": ["leverage", "synergy", "stakeholders", "ecosystem"]
}

Pass 3 — Personality:
{
  "persona_archetype": "serial solo founder who ships fast, publishes everything, and treats failure as data",
  "core_beliefs": ["shipping beats planning", "profitability beats funding", "transparency builds audience"],
  "expressed_frustrations": ["VC hype culture", "founders who plan without shipping", "gatekeeping"],
  "emotional_posture": "matter-of-fact, no hype, quietly proud of weird path",
  "celebration_style": "posts raw numbers + context + what they learned, never just bragging",
  "content_philosophy": "radical transparency — share everything including failures and revenue",
  "audience_intent": "indie hackers, solo founders, digital nomads",
  "implicit_niche": "profitability-first productized consulting and micro-SaaS"
}
""".strip()


class ProfileService:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._profiles: dict[str, ProfileResponse] = {}

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _default_profile(self) -> VoiceProfile:
        return VoiceProfile()

    @staticmethod
    def _parse_datetime(value: str | None) -> datetime | None:
        if not value:
            return None
        normalized = value.replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(normalized)
        except ValueError:
            return None

    def _preprocess_tweets(self, raw_tweets: list[str]) -> list[str]:
        """
        Strip URL noise, deduplicate, and remove empty lines.
        This is the single most important pre-processing step —
        without it, URL fragments like 'http', 'com', 'appthetics'
        contaminate every single extracted field.
        """
        cleaned: list[str] = []
        seen: set[str] = set()

        for tweet in raw_tweets:
            # Remove full URLs (t.co/... and http[s]:// links)
            text = _URL_PATTERN.sub("", tweet).strip()

            # Remove standalone @ mentions from the START of tweets
            # (these are reply-to markers, not the user's voice)
            text = re.sub(r"^(@\w+\s+)+", "", text).strip()

            # Collapse excessive whitespace
            text = re.sub(r"\s{3,}", "\n", text).strip()

            if not text or len(text) < 5:
                continue

            key = text.lower()
            if key in seen:
                continue
            seen.add(key)
            cleaned.append(text)

        return cleaned

    def _dedupe_tweets(self, request: ProfileAnalyzeRequest) -> list[str]:
        raw = [item.text.strip() for item in request.tweets if item.text.strip()]
        preprocessed = self._preprocess_tweets(raw)
        return preprocessed[: request.analysis_tweet_count]

    def _extract_json(self, raw_text: str) -> Any:
        cleaned = raw_text.strip()
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE).strip()
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()

        candidates = [cleaned]
        first_brace = cleaned.find("{")
        last_brace = cleaned.rfind("}")
        if 0 <= first_brace < last_brace:
            candidates.append(cleaned[first_brace: last_brace + 1])

        for candidate in candidates:
            try:
                return json.loads(candidate)
            except json.JSONDecodeError:
                continue

        raise ValueError("Model output was not valid JSON.")

    async def _persist_profile(self, user_id: str, response: ProfileResponse) -> None:
        if supabase_store.enabled:
            try:
                row = await supabase_store.upsert_voice_profile(
                    user_id=user_id,
                    profile_json=response.profile.model_dump(),
                    source_tweet_count=response.source_tweet_count,
                )
                response.updated_at = self._parse_datetime(row.get("updated_at")) or response.updated_at
            except Exception:
                pass

        async with self._lock:
            self._profiles[user_id] = response

    # ── Pass 1: Writing Structure ──────────────────────────────────────────────

    def _pass1_system_prompt(self) -> str:
        return (
            "You are an expert writing analyst specializing in personal voice on Twitter/X.\n"
            "Your ONLY job in this pass is to analyze the MECHANICAL WRITING PATTERNS — "
            "how the creator physically structures their tweets.\n\n"
            "DO NOT comment on topics, beliefs, or opinions. Focus exclusively on form:\n"
            "- Sentence length and rhythm\n"
            "- How they open tweets (hook patterns)\n"
            "- Actual VERBATIM first phrases from their best hooks — copy the exact words\n"
            "- Line break and paragraph habits\n"
            "- How they close tweets\n"
            "- Rhetorical devices they repeat\n\n"
            "CRITICAL RULE: Be so specific that a ghostwriter could clone this person's format "
            "without ever reading their tweets. Generic descriptions like 'writes clearly' are FAILURES.\n"
            "If you cannot find enough evidence for a field, write exactly: 'insufficient data'\n\n"
            f"FORMAT REFERENCE (different creator, just for schema):\n{_ONESHOT_EXAMPLE}\n\n"
            "Return ONLY valid JSON — no markdown, no code fences, no explanation.\n"
            "Required fields: avg_words_per_tweet (int), line_breaks, punctuation, tweet_endings, "
            "hook_patterns (list), verbatim_hooks (list — EXACT words from tweets), "
            "sentence_style (string), paragraph_structure (string), closing_move (string), "
            "rhetorical_device (string)"
        )

    def _pass1_user_prompt(self, tweet_block: str, name: str, count: int) -> str:
        return (
            f"Analyze the writing mechanics of {name or 'this creator'} from {count} tweets.\n"
            "Focus ONLY on HOW they write, not WHAT they write about.\n\n"
            "TWEETS (URLs already removed):\n"
            f"{tweet_block}"
        )

    # ── Pass 2: Vocabulary Fingerprint ────────────────────────────────────────

    def _pass2_system_prompt(self) -> str:
        return (
            "You are a computational linguist analyzing personal vocabulary on Twitter/X.\n"
            "Your ONLY job is to extract this creator's UNIQUE LINGUISTIC FINGERPRINT.\n\n"
            "Focus on:\n"
            "- Phrases they ACTUALLY REPEAT verbatim (not just frequent words — real multi-word phrases)\n"
            "- How they begin sentences (copy actual sentence starters exactly)\n"
            "- Their charged/power words — words they reach for when making a strong point\n"
            "- What they conspicuously AVOID (look for absence — no exclamation marks? no hashtags? "
            "no filler words?)\n"
            "- The overall vocabulary register (casual/technical/blunt/academic etc.)\n\n"
            "CRITICAL RULE: 'actual_recurring_phrases' must contain VERBATIM phrases that appear "
            "2+ times across the tweets. NOT paraphrases. NOT summaries. The EXACT words.\n"
            "If you cannot find real evidence, write 'insufficient data' or leave the list empty.\n"
            "DO NOT invent phrases that don't exist in the tweets.\n\n"
            f"FORMAT REFERENCE (different creator, just for schema):\n{_ONESHOT_EXAMPLE}\n\n"
            "Return ONLY valid JSON — no markdown, no code fences.\n"
            "Required fields: actual_recurring_phrases (list), sentence_starters (list), "
            "power_words (list), filler_avoidance (list), vocabulary_register (string), "
            "signature_phrases (list), preferred_lingo (list), avoided_words (list)"
        )

    def _pass2_user_prompt(self, tweet_block: str, name: str, count: int) -> str:
        return (
            f"Extract the linguistic fingerprint of {name or 'this creator'} from {count} tweets.\n"
            "For EACH phrase you list in actual_recurring_phrases, it must appear verbatim "
            "in at least 2 different tweets in the corpus below.\n\n"
            "TWEETS (URLs already removed):\n"
            f"{tweet_block}"
        )

    # ── Pass 3: Personality & Worldview ───────────────────────────────────────

    def _pass3_system_prompt(self) -> str:
        return (
            "You are a behavioral analyst and ghostwriter profiling a Twitter/X creator.\n"
            "Your ONLY job is to extract the PERSONALITY, WORLDVIEW, and PERSONA of this creator.\n\n"
            "Focus on:\n"
            "- Who IS this person in one sentence (persona_archetype)\n"
            "- What do they genuinely BELIEVE — only what has direct evidence in the tweets\n"
            "- What FRUSTRATES or angers them — direct evidence only\n"
            "- How they emotionally PRESENT themselves (emotional posture)\n"
            "- How they SHARE WINS — do they post raw numbers? Add lessons? Self-deprecate?\n"
            "- Their philosophy about what makes good content\n"
            "- Who they're WRITING FOR (their intended audience)\n"
            "- Their true niche (often more specific than stated topics)\n\n"
            "CRITICAL RULE: Only include things supported by DIRECT EVIDENCE in the tweets. "
            "If no evidence exists for a field, leave it empty. "
            "DO NOT infer, assume, or fabricate traits.\n\n"
            f"FORMAT REFERENCE (different creator, just for schema):\n{_ONESHOT_EXAMPLE}\n\n"
            "Return ONLY valid JSON — no markdown, no code fences.\n"
            "Required fields: persona_archetype (string), core_beliefs (list), "
            "expressed_frustrations (list), emotional_posture (string), "
            "celebration_style (string), content_philosophy (string), "
            "audience_intent (string), implicit_niche (string), "
            "opinions (list), current_build (string), current_learning (string), goal (string), "
            "topics (list — max 8 meaningful topic PHRASES not single generic words)"
        )

    def _pass3_user_prompt(
        self,
        tweet_block: str,
        name: str,
        bio: str,
        pinned_tweet: str,
        count: int,
        custom_prompt: str | None,
    ) -> str:
        context_lines = []
        if name:
            context_lines.append(f"Name hint: {name}")
        if bio:
            context_lines.append(f"Bio: {bio}")
        if pinned_tweet:
            context_lines.append(f"Pinned tweet (their best/most important): {pinned_tweet}")
        if custom_prompt:
            context_lines.append(f"Analyst note: {custom_prompt}")

        context_block = "\n".join(context_lines) + "\n\n" if context_lines else ""

        return (
            f"{context_block}"
            f"Extract the personality and worldview of {name or 'this creator'} from {count} tweets.\n"
            "Only include beliefs and frustrations with DIRECT EVIDENCE in the tweets below.\n\n"
            "TWEETS (URLs already removed):\n"
            f"{tweet_block}"
        )

    # ── LLM call wrapper ──────────────────────────────────────────────────────

    async def _run_pass(
        self,
        *,
        pass_name: str,
        system_prompt: str,
        user_prompt: str,
        provider: ProviderName,
        model: str,
        api_key: str,
    ) -> dict[str, Any]:
        """Run one extraction pass with one retry on JSON parse failure."""
        raw_output = ""

        for attempt in range(2):
            try:
                if attempt == 0:
                    raw_output = await provider_adapter.generate_text(
                        provider=provider,
                        model=model,
                        api_key=api_key,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        max_tokens=3000,
                        temperature=0.1,
                    )
                else:
                    repair_prompt = (
                        f"Your previous output for the '{pass_name}' pass was not valid JSON.\n"
                        f"Original output:\n{raw_output[:1200]}\n\n"
                        "Return the CORRECTED JSON only — no markdown, no explanation, no code fences."
                    )
                    raw_output = await provider_adapter.generate_text(
                        provider=provider,
                        model=model,
                        api_key=api_key,
                        system_prompt=system_prompt,
                        user_prompt=repair_prompt,
                        max_tokens=3000,
                        temperature=0.05,
                    )

                result = self._extract_json(raw_output)
                if isinstance(result, dict):
                    return result

            except (ProviderAdapterError, ValueError):
                continue

        return {}  # Return empty dict on total failure — gracefully merged downstream

    # ── Profile assembly from all 3 passes ────────────────────────────────────

    def _assemble_profile(
        self,
        *,
        pass1: dict[str, Any],
        pass2: dict[str, Any],
        pass3: dict[str, Any],
        request: ProfileAnalyzeRequest,
        previous: VoiceProfile,
    ) -> VoiceProfile:
        """Merge all three pass outputs into a single rich VoiceProfile."""

        def _str(d: dict, key: str, fallback: str = "") -> str:
            v = d.get(key, "")
            if isinstance(v, str) and v.strip() and v.strip().lower() != "insufficient data":
                return v.strip()
            return fallback

        def _list(d: dict, key: str, fallback: list | None = None) -> list[str]:
            v = d.get(key, [])
            if isinstance(v, list):
                return [str(x).strip() for x in v if str(x).strip() and str(x).strip().lower() != "insufficient data"]
            return fallback or []

        def _int(d: dict, key: str, fallback: int = 0) -> int:
            v = d.get(key, fallback)
            try:
                return int(v)
            except (TypeError, ValueError):
                return fallback

        # ── Pass 1: Structure ──────────────────────────────────────────────────
        lb = _str(pass1, "line_breaks", previous.structure.line_breaks)
        if lb not in ("frequent", "occasional", "rare"):
            lb = previous.structure.line_breaks

        punct = _str(pass1, "punctuation", previous.structure.punctuation)
        if punct not in ("minimal", "moderate", "heavy"):
            punct = previous.structure.punctuation

        endings = _str(pass1, "tweet_endings", previous.structure.tweet_endings)
        if endings not in ("statement", "question", "cta", "mixed"):
            endings = previous.structure.tweet_endings

        structure = VoiceStructure(
            avg_words_per_tweet=_int(pass1, "avg_words_per_tweet", previous.structure.avg_words_per_tweet),
            line_breaks=lb,  # type: ignore[arg-type]
            punctuation=punct,  # type: ignore[arg-type]
            tweet_endings=endings,  # type: ignore[arg-type]
            hook_patterns=_list(pass1, "hook_patterns") or previous.structure.hook_patterns,
            verbatim_hooks=_list(pass1, "verbatim_hooks") or previous.structure.verbatim_hooks,
            sentence_style=_str(pass1, "sentence_style") or previous.structure.sentence_style,
            paragraph_structure=_str(pass1, "paragraph_structure") or previous.structure.paragraph_structure,
            closing_move=_str(pass1, "closing_move") or previous.structure.closing_move,
            rhetorical_device=_str(pass1, "rhetorical_device") or previous.structure.rhetorical_device,
        )

        # ── Pass 2: Vocabulary ────────────────────────────────────────────────
        vocabulary = VoiceVocabulary(
            signature_phrases=_list(pass2, "signature_phrases") or previous.vocabulary.signature_phrases,
            preferred_lingo=_list(pass2, "preferred_lingo") or previous.vocabulary.preferred_lingo,
            avoided_words=_list(pass2, "avoided_words") or previous.vocabulary.avoided_words,
            actual_recurring_phrases=_list(pass2, "actual_recurring_phrases") or previous.vocabulary.actual_recurring_phrases,
            sentence_starters=_list(pass2, "sentence_starters") or previous.vocabulary.sentence_starters,
            power_words=_list(pass2, "power_words") or previous.vocabulary.power_words,
            filler_avoidance=_list(pass2, "filler_avoidance") or previous.vocabulary.filler_avoidance,
            vocabulary_register=_str(pass2, "vocabulary_register") or previous.vocabulary.vocabulary_register,
        )

        # ── Pass 3: Personality ────────────────────────────────────────────────
        raw_engagement = _str(pass3, "engagement_type", previous.engagement_type)
        valid_engagement = ("replies", "quotes", "threads", "polls", "mixed", "bookmarks")
        engagement_type = raw_engagement if raw_engagement in valid_engagement else previous.engagement_type

        personality = VoicePersonality(
            persona_archetype=_str(pass3, "persona_archetype") or previous.personality.persona_archetype,
            core_beliefs=_list(pass3, "core_beliefs") or previous.personality.core_beliefs,
            expressed_frustrations=_list(pass3, "expressed_frustrations") or previous.personality.expressed_frustrations,
            emotional_posture=_str(pass3, "emotional_posture") or previous.personality.emotional_posture,
            celebration_style=_str(pass3, "celebration_style") or previous.personality.celebration_style,
            content_philosophy=_str(pass3, "content_philosophy") or previous.personality.content_philosophy,
            audience_intent=_str(pass3, "audience_intent") or previous.personality.audience_intent,
            implicit_niche=_str(pass3, "implicit_niche") or previous.personality.implicit_niche,
        )

        return VoiceProfile(
            name=request.name or previous.name,
            bio=request.bio or previous.bio,
            pinned_tweet=request.pinned_tweet or previous.pinned_tweet,
            structure=structure,
            topics=_list(pass3, "topics")[:8] or previous.topics,
            vocabulary=vocabulary,
            confidence=VoiceConfidence(
                hedges_or_bold=previous.confidence.hedges_or_bold,
                contrarian=previous.confidence.contrarian,
                shares_failures=previous.confidence.shares_failures,
            ),
            engagement_type=engagement_type,  # type: ignore[arg-type]
            personality=personality,
            current_build=_str(pass3, "current_build") or previous.current_build,
            current_learning=_str(pass3, "current_learning") or previous.current_learning,
            opinions=_list(pass3, "opinions") or previous.opinions,
            blocklist=previous.blocklist,
            style_references=previous.style_references,
            goal=_str(pass3, "goal") or previous.goal,
        )

    # ── Public API ────────────────────────────────────────────────────────────

    async def get_profile(self, user_id: str) -> ProfileResponse:
        async with self._lock:
            current = self._profiles.get(user_id)
            if current is not None:
                return current

        if supabase_store.enabled:
            try:
                row = await supabase_store.get_voice_profile(user_id=user_id)
                if row and isinstance(row, dict):
                    profile_payload = row.get("profile_json")
                    if isinstance(profile_payload, str):
                        profile_payload = json.loads(profile_payload)
                    profile = VoiceProfile.model_validate(profile_payload)
                    response = ProfileResponse(
                        profile=profile,
                        source_tweet_count=int(row.get("source_tweet_count", 0) or 0),
                        updated_at=self._parse_datetime(row.get("updated_at")),
                    )
                    async with self._lock:
                        self._profiles[user_id] = response
                    return response
            except Exception:
                pass

        seeded = ProfileResponse(profile=self._default_profile(), source_tweet_count=0, updated_at=None)
        async with self._lock:
            self._profiles[user_id] = seeded
        return seeded

    async def update_manual_profile(
        self,
        user_id: str,
        update: ManualProfileUpdateRequest,
    ) -> ProfileResponse:
        current = await self.get_profile(user_id)
        base = current.profile.model_copy(deep=True)
        payload = update.model_dump(exclude_none=True)

        if "name" in payload:
            base.name = payload["name"]
        if "bio" in payload:
            base.bio = payload["bio"]
        if "current_build" in payload:
            base.current_build = payload["current_build"]
        if "current_learning" in payload:
            base.current_learning = payload["current_learning"]
        if "goal" in payload:
            base.goal = payload["goal"]
        if "style_references" in payload:
            base.style_references = payload["style_references"]

        response = ProfileResponse(
            profile=base,
            source_tweet_count=current.source_tweet_count,
            updated_at=datetime.now(timezone.utc),
        )
        await self._persist_profile(user_id=user_id, response=response)
        return response

    async def analyze_profile(
        self,
        *,
        user_id: str,
        request: ProfileAnalyzeRequest,
        provider: ProviderName,
        model: str,
        provider_api_key: str,
    ) -> ProfileResponse:
        current = await self.get_profile(user_id)
        selected_tweets = self._dedupe_tweets(request)

        if not selected_tweets:
            return current

        # Format numbered tweet block for the LLM
        tweet_block = "\n".join(
            f"{idx + 1}. {text}" for idx, text in enumerate(selected_tweets)
        )
        name = request.name or current.profile.name or "this creator"
        count = len(selected_tweets)

        # ── Run all 3 passes concurrently ─────────────────────────────────────
        pass1_result, pass2_result, pass3_result = await asyncio.gather(
            self._run_pass(
                pass_name="structural-analysis",
                system_prompt=self._pass1_system_prompt(),
                user_prompt=self._pass1_user_prompt(tweet_block, name, count),
                provider=provider,
                model=model,
                api_key=provider_api_key,
            ),
            self._run_pass(
                pass_name="vocabulary-fingerprint",
                system_prompt=self._pass2_system_prompt(),
                user_prompt=self._pass2_user_prompt(tweet_block, name, count),
                provider=provider,
                model=model,
                api_key=provider_api_key,
            ),
            self._run_pass(
                pass_name="personality-worldview",
                system_prompt=self._pass3_system_prompt(),
                user_prompt=self._pass3_user_prompt(
                    tweet_block, name,
                    request.bio or "",
                    request.pinned_tweet or "",
                    count,
                    request.custom_prompt,
                ),
                provider=provider,
                model=model,
                api_key=provider_api_key,
            ),
        )

        # Assemble all passes into the final profile
        profile = self._assemble_profile(
            pass1=pass1_result,
            pass2=pass2_result,
            pass3=pass3_result,
            request=request,
            previous=current.profile,
        )

        response = ProfileResponse(
            profile=profile,
            source_tweet_count=count,
            updated_at=datetime.now(timezone.utc),
        )
        await self._persist_profile(user_id=user_id, response=response)
        return response


profile_service = ProfileService()
