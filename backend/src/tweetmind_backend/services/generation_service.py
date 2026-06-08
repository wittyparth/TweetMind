from __future__ import annotations

import json
import re
import time
from typing import Any

from tweetmind_backend.schemas.generation import (
    GenerationMode,
    GenerationMeta,
    GenerationRequest,
    GenerationResponse,
    GenerationVariant,
    SafetyResult,
)
from tweetmind_backend.schemas.profile import VoiceProfile
from tweetmind_backend.services.provider_adapter import ProviderAdapterError, provider_adapter

# ── Engagement goal mechanics ─────────────────────────────────────────────────

VIRAL_MECHANICS: dict[str, str] = {
    "likes": (
        "Primary goal is LIKES — engineer for emotional resonance:\n"
        "- Tap into a universally felt but rarely articulated experience\n"
        "- Make the reader think 'this is me' — extreme specificity creates this\n"
        "- Avoid generic advice — go hyper-specific to one moment/feeling/realization\n"
        "- The reader should feel seen, not lectured\n"
        "Signal: LIKES = emotional resonance, relatability, 'this is me'"
    ),
    "reposts": (
        "Primary goal is REPOSTS — engineer for social currency:\n"
        "- Make sharing it feel like it makes THEM look smart or helpful\n"
        "- Include something their network will genuinely benefit from\n"
        "- Format as a 'you need to know this' type of content\n"
        "- Clarity is more important than cleverness here\n"
        "Signal: REPOSTS = social currency, 'my followers need this'"
    ),
    "replies": (
        "Primary goal is REPLIES — engineer for engagement and debate:\n"
        "- End with a genuine open question that demands an answer\n"
        "- OR make a bold claim so specific that people feel compelled to respond\n"
        "- Leave something intentionally incomplete — let the reply complete it\n"
        "- Make your position clear enough to agree OR disagree with\n"
        "Signal: REPLIES = controversy, curiosity, question, debate"
    ),
    "bookmarks": (
        "Primary goal is BOOKMARKS — engineer for long-term value:\n"
        "- Include specific non-obvious insight, framework, or resource list\n"
        "- Structure it so people can reference it later (numbered, clear headings)\n"
        "- The information must be dense enough to be worth returning to\n"
        "- Evergreen content bookmarks more than timely content\n"
        "Signal: BOOKMARKS = high value info, resources, frameworks, reference"
    ),
    "quotes": (
        "Primary goal is QUOTES — engineer for strong reactions:\n"
        "- Make a bold enough claim that people feel compelled to add their take\n"
        "- Be polarizing in a defensible way — not just edgy for its own sake\n"
        "- State things with conviction — hedging kills quote potential\n"
        "- The ideal quote tweet is one where response options are rich\n"
        "Signal: QUOTES = strong opinion to react to, something to add to"
    ),
    "follows": (
        "Primary goal is FOLLOWS — engineer for perceived authority:\n"
        "- Show consistent niche expertise that makes them want MORE\n"
        "- Give a taste of depth — make them feel they'd miss out by not following\n"
        "- Hint at a bigger body of knowledge behind this single tweet\n"
        "- Be the clearest explanation of a concept they've struggled with\n"
        "Signal: FOLLOWS = consistent niche authority, 'want more from them'"
    ),
}

EMOTION_GUIDE: dict[str, str] = {
    "awe": (
        "Trigger AWE — use for: novel ideas, bold predictions, impressive builds.\n"
        "Make them feel the scale or depth of something they hadn't considered.\n"
        "High-arousal emotions drive sharing — awe spreads exponentially faster than low-arousal content."
    ),
    "amusement": (
        "Trigger AMUSEMENT — use for: relatable experiences, memes, dev humor.\n"
        "Make them laugh or smile with recognition — the more specific the better."
    ),
    "surprise": (
        "Trigger SURPRISE — use for: contrarian takes, unexpected insights.\n"
        "Contradict what they expected to read. Novelty breaks the pattern of endless scrolling.\n"
        "When your tweet contradicts common wisdom with evidence, people stop to engage."
    ),
    "excitement": (
        "Trigger EXCITEMENT — use for: launches, achievements, new tools.\n"
        "Make them feel the energy of something new happening — urgency + opportunity."
    ),
}

CONTENT_TYPE_GUIDE: dict[str, str] = {
    "TYPE_01": (
        "HIGH VALUE KNOWLEDGE — Goal: bookmarks, reposts\n"
        "Pattern: specific insight most people don't know\n"
        "Rule: must be non-obvious — obvious knowledge gets ignored\n"
        'Example hook: "most devs use env vars wrong. here\'s what actually happens in prod:"'
    ),
    "TYPE_02": (
        "CURATED RESOURCES — Goal: bookmarks, follows\n"
        "Pattern: list of tools/repos/courses with context WHY each one matters\n"
        "Rule: your curation opinion is the value, not just the list\n"
        'Example hook: "5 github repos that taught me more than any course:"'
    ),
    "TYPE_03": (
        "TRENDING NEWS REACTION — Goal: impressions, views, quotes\n"
        "Pattern: react to breaking news + add your expert take\n"
        "Rule: timing is everything — a tweet loses half its boost every 6 hours\n"
        'Example hook: "here\'s what the GPT-5 announcement means for backend engineers:"'
    ),
    "TYPE_04": (
        "MEME / RELATABLE FORMAT — Goal: likes, reposts, quotes\n"
        "Pattern: widely understood format applied to your niche\n"
        "Rule: the format does the work — your job is the niche application\n"
        "Example: Drake meme format applied to system design concepts"
    ),
    "TYPE_05": (
        "NOVEL / CREATIVE TAKE — Goal: quotes, replies, follows\n"
        "Pattern: completely unexpected angle on a familiar topic\n"
        "Rule: must genuinely surprise — not just slightly different\n"
        'Example hook: "dark mode for books would reduce eye strain by 60%. publishers are leaving billions on the table."'
    ),
    "TYPE_06": (
        "PERSONAL STORY / JOURNEY — Goal: follows, replies, reposts\n"
        "Pattern: compress your entire experience into one punchy post, hyped up\n"
        "Rule: specificity is everything — vague stories die\n"
        'Example hook: "9 months ago i couldn\'t build a real backend. today i have 3 deployed apps. here\'s exactly what changed:"'
    ),
    "TYPE_07": (
        "CONTRARIAN TAKE — Goal: replies, quotes, impressions\n"
        "Pattern: state the opposite of the popular opinion with confidence\n"
        "Rule: must have a real argument behind it — contrarian without substance gets ratio'd\n"
        "Research: each word expressing moral outrage increased retweet rate by 17%\n"
        'Example hook: "leetcode grinding is the most overrated way to become a better engineer. change my mind."'
    ),
    "TYPE_08": (
        "ACHIEVEMENT FLEX (subtle) — Goal: follows, likes\n"
        "Pattern: milestone + what you learned + one line takeaway\n"
        "Rule: the lesson must be the star, not the number\n"
        'Example hook: "ghostwriter just hit 50 active users. built with langgraph, 5 agents, zero paid marketing. the one thing that mattered:"'
    ),
    "TYPE_09": (
        "RELATABLE DEV EXPERIENCE — Goal: likes, replies, reposts\n"
        "Pattern: describe a universally felt but rarely articulated dev experience\n"
        "Rule: must be hyper-specific not generic — the more precise, the more resonant\n"
        'Example hook: "that moment when you fix a bug by deleting code you were afraid to touch for 3 months"'
    ),
    "TYPE_10": (
        "BOLD PREDICTION — Goal: quotes, replies, bookmarks\n"
        "Pattern: strong claim about where something is going\n"
        "Rule: must be specific and time-bound — vague predictions are boring\n"
        'Example hook: "in 18 months most junior dev jobs will be AI. the engineers who understand system design will be fine. here\'s why:"'
    ),
    "TYPE_11": (
        "TEACH IN PUBLIC — Goal: bookmarks, follows\n"
        "Pattern: explain one concept from first principles in a way nobody else does\n"
        "Rule: your explanation must be noticeably cleaner than what already exists\n"
        'Example hook: "nobody explains RAG properly. here\'s the actual mental model:"'
    ),
    "TYPE_12": (
        "BEFORE / AFTER — Goal: reposts, follows, likes\n"
        "Pattern: show transformation with specifics\n"
        "Rule: the contrast must be dramatic and the path must be clear\n"
        'Example hook: "before: 200ms API response. after: 2ms. here\'s the exact change:"'
    ),
    "TYPE_13": (
        "HONEST FAILURE — Goal: replies, follows, likes\n"
        "Pattern: share a real mistake or failure + lesson\n"
        "Rule: the lesson must be genuinely useful, not just self-flagellation\n"
        "Research: sharing failures with vulnerability consistently outperforms polished advice threads\n"
        'Example hook: "i spent 3 months building a feature nobody used. here\'s what i missed:"'
    ),
    "TYPE_14": (
        "COMPARISON / CONTRAST — Goal: reposts, bookmarks, quotes\n"
        "Pattern: X vs Y done with genuine nuance and a clear winner\n"
        "Rule: TAKE A SIDE — wishy-washy comparisons get ignored\n"
        'Example hook: "fastapi vs django for production backends. after building both i have a clear answer:"'
    ),
    "TYPE_15": (
        "COMPILED LIST (EVERGREEN) — Goal: bookmarks, reposts\n"
        "Pattern: comprehensive list that becomes a reference people save and return to\n"
        "Rule: must go deeper than surface level — shallow lists get scrolled past\n"
        'Example hook: "every security vulnerability i\'ve built protection against in production:"'
    ),
}


class GenerationService:
    def _character_limit(self, mode: GenerationMode, output_mode: str) -> int:
        if mode in ("reply", "quote"):
            return 280
        if output_mode == "short":
            return 280
        if output_mode == "medium":
            return 800
        return 3000  # thread — LLM generates full thread text

    def _trim_text(self, text: str, limit: int) -> str:
        if len(text) <= limit:
            return text
        trimmed = text[: max(0, limit - 1)].rstrip()
        return f"{trimmed}…"

    def _extract_json(self, raw_text: str) -> Any:
        cleaned = raw_text.strip()
        cleaned = re.sub(r"^```(?:json)?", "", cleaned, flags=re.IGNORECASE).strip()
        cleaned = re.sub(r"```$", "", cleaned).strip()

        candidates = [cleaned]
        first_brace = cleaned.find("{")
        last_brace = cleaned.rfind("}")
        if 0 <= first_brace < last_brace:
            candidates.append(cleaned[first_brace : last_brace + 1])

        first_bracket = cleaned.find("[")
        last_bracket = cleaned.rfind("]")
        if 0 <= first_bracket < last_bracket:
            candidates.append(cleaned[first_bracket : last_bracket + 1])

        for candidate in candidates:
            try:
                return json.loads(candidate)
            except json.JSONDecodeError:
                continue

        raise ValueError("Model output was not valid JSON.")

    def _normalize_variants(self, parsed: Any, limit: int) -> list[GenerationVariant]:
        # Accept {"variants": [...]} or plain [...]
        if isinstance(parsed, dict):
            raw_variants = parsed.get("variants") or parsed.get("tweets") or []
        elif isinstance(parsed, list):
            raw_variants = parsed
        else:
            raw_variants = []

        if not isinstance(raw_variants, list) or not raw_variants:
            raise ValueError("Generation JSON must include a variants list.")

        variants: list[GenerationVariant] = []
        for idx, item in enumerate(raw_variants[:3]):
            if isinstance(item, str):
                text = item.strip()
                angle = f"Variant {idx + 1}"
            elif isinstance(item, dict):
                text = str(item.get("text", "")).strip()
                angle = str(item.get("angle", f"Variant {idx + 1}")).strip() or f"Variant {idx + 1}"
            else:
                continue
            if not text:
                continue
            text = self._trim_text(text=text, limit=limit)
            variants.append(
                GenerationVariant(
                    text=text,
                    angle=angle,
                    char_count=len(text),
                    safety=SafetyResult(contains_blocked_topic=False, blocked_matches=[]),
                )
            )

        if not variants:
            raise ValueError("No valid variants in model output.")

        if len(variants) < 3:
            raise ValueError(f"Only {len(variants)} variants returned — expected exactly 3.")

        # Uniqueness check
        lower_texts = [v.text.lower() for v in variants]
        if len(set(lower_texts)) != len(lower_texts):
            raise ValueError("Generated variants were not unique.")

        return variants

    def _detect_blocked(self, text: str, blocklist: list[str]) -> tuple[bool, list[str]]:
        normalized = text.lower()
        matches = sorted({term for term in blocklist if term and term.lower() in normalized})
        return (len(matches) > 0, matches)

    def _apply_safety(
        self, variants: list[GenerationVariant], blocklist: list[str], limit: int
    ) -> list[GenerationVariant]:
        safe_variants: list[GenerationVariant] = []
        for variant in variants:
            has_blocked, blocked_matches = self._detect_blocked(variant.text, blocklist)
            safe_text = variant.text
            if has_blocked:
                for blocked in blocked_matches:
                    safe_text = re.sub(re.escape(blocked), "", safe_text, flags=re.IGNORECASE)
                safe_text = " ".join(safe_text.split())
                safe_text = self._trim_text(safe_text, limit)
            safe_variants.append(
                GenerationVariant(
                    text=safe_text,
                    angle=variant.angle,
                    char_count=len(safe_text),
                    safety=SafetyResult(
                        contains_blocked_topic=has_blocked,
                        blocked_matches=blocked_matches,
                    ),
                )
            )
        return safe_variants

    # ── Prompt building ───────────────────────────────────────────────────────

    def _serialize_profile(self, profile: VoiceProfile) -> str:
        """Serialize full voice profile for LLM — all new rich fields included."""
        lines: list[str] = [f"Name: {profile.name or 'Unknown'}"]

        if profile.bio:
            lines.append(f'Bio: "{profile.bio}"')
        if profile.pinned_tweet:
            lines.append(f'Pinned tweet (peak performance): "{profile.pinned_tweet}"')

        # ── Persona Archetype (most important framing line) ────────────────────
        personality = getattr(profile, "personality", None)
        if personality and getattr(personality, "persona_archetype", ""):
            lines += ["", f"PERSONA: {personality.persona_archetype}"]

        # ── Writing DNA ────────────────────────────────────────────────────────
        lines += [
            "",
            "Writing Structure:",
            f"- Avg length: {profile.structure.avg_words_per_tweet} words/tweet",
            f"- Line breaks: {profile.structure.line_breaks}",
            f"- Punctuation: {profile.structure.punctuation}",
            f"- Closing style: {profile.structure.tweet_endings}",
        ]

        if getattr(profile.structure, "sentence_style", ""):
            lines.append(f"- Sentence style: {profile.structure.sentence_style}")
        if getattr(profile.structure, "paragraph_structure", ""):
            lines.append(f"- Paragraph structure: {profile.structure.paragraph_structure}")
        if getattr(profile.structure, "closing_move", ""):
            lines.append(f"- Closing move: {profile.structure.closing_move}")
        if getattr(profile.structure, "rhetorical_device", ""):
            lines.append(f"- Rhetorical device: {profile.structure.rhetorical_device}")

        # ── Hook Patterns (copy EXACTLY) ───────────────────────────────────────
        hook_patterns = getattr(profile.structure, "hook_patterns", [])
        verbatim_hooks = getattr(profile.structure, "verbatim_hooks", [])
        if hook_patterns:
            lines += ["", f"Hook patterns they use: {', '.join(hook_patterns[:4])}"]
        if verbatim_hooks:
            lines.append(
                "VERBATIM hook openings (match this exact energy and format): "
                + " | ".join(f'"{h}"' for h in verbatim_hooks[:5])
            )

        # ── Vocabulary Fingerprint ─────────────────────────────────────────────
        vocab = profile.vocabulary
        vr = getattr(vocab, "vocabulary_register", "")
        if vr:
            lines += ["", f"Vocabulary register: {vr}"]

        actual_phrases = getattr(vocab, "actual_recurring_phrases", [])
        if actual_phrases:
            lines.append(
                f"VERBATIM recurring phrases (weave in naturally): {', '.join(repr(p) for p in actual_phrases[:6])}"
            )

        starters = getattr(vocab, "sentence_starters", [])
        if starters:
            lines.append(f"How they begin sentences: {', '.join(repr(s) for s in starters[:5])}")

        power_words = getattr(vocab, "power_words", [])
        if power_words:
            lines.append(f"Power words (reach for these): {', '.join(power_words[:8])}")

        if vocab.signature_phrases:
            lines.append(f"Old signature phrases: {', '.join(vocab.signature_phrases[:5])}")
        if vocab.preferred_lingo:
            lines.append(f"Preferred lingo: {', '.join(vocab.preferred_lingo[:8])}")

        filler_avoid = getattr(vocab, "filler_avoidance", [])
        if filler_avoid or vocab.avoided_words:
            combined = list({*filler_avoid, *vocab.avoided_words})[:10]
            lines.append(f"NEVER use these words: {', '.join(combined)}")

        # ── Confidence & Personality ───────────────────────────────────────────
        lines += [
            "",
            "Personality:",
            f"- Confidence style: {profile.confidence.hedges_or_bold}",
            f"- Contrarian: {profile.confidence.contrarian}",
            f"- Shares failures: {profile.confidence.shares_failures}",
            f"- Engagement style: {profile.engagement_type}",
        ]

        if personality:
            if getattr(personality, "emotional_posture", ""):
                lines.append(f"- Emotional posture: {personality.emotional_posture}")
            if getattr(personality, "celebration_style", ""):
                lines.append(f"- How they share wins: {personality.celebration_style}")
            if getattr(personality, "content_philosophy", ""):
                lines.append(f"- Content philosophy: {personality.content_philosophy}")

            core_beliefs = getattr(personality, "core_beliefs", [])
            if core_beliefs:
                lines += ["", f"Core beliefs: {'; '.join(core_beliefs[:3])}"]

            frustrations = getattr(personality, "expressed_frustrations", [])
            if frustrations:
                lines.append(f"Things they push back against: {', '.join(frustrations[:3])}")

            implicit_niche = getattr(personality, "implicit_niche", "")
            if implicit_niche:
                lines.append(f"True niche: {implicit_niche}")

        # ── Context & Goals ────────────────────────────────────────────────────
        if profile.topics:
            lines += ["", f"Core topics: {', '.join(profile.topics)}"]
        if profile.opinions:
            lines.append(f"Strong opinions: {'; '.join(profile.opinions[:3])}")
        if profile.current_build:
            lines.append(f"Currently building: {profile.current_build}")
        if profile.current_learning:
            lines.append(f"Currently learning: {profile.current_learning}")
        if profile.goal:
            lines.append(f"Goal on X: {profile.goal}")
        if profile.style_references:
            lines.append(f"Influenced by: {', '.join(profile.style_references)}")

        return "\n".join(lines)

    def _build_system_prompt(self, mode: GenerationMode, limit: int, profile: "VoiceProfile | None" = None) -> str:
        mode_desc = {
            "tweet": "Write ORIGINAL tweets.",
            "reply": (
                "Write CONVERSATIONAL REPLIES directly to the person. "
                "Sound like a smart friend texting back — NOT a formal response."
            ),
            "quote": (
                "Write QUOTE TWEETS for your own audience commenting on the quoted post. "
                "Must be a genuinely interesting take, not just agreement."
            ),
        }[mode]

        # Add contrarian mandate when profile says so
        contrarian_rule = ""
        if profile and getattr(profile.confidence, "contrarian", False):
            contrarian_rule = (
                "11. This creator is CONTRARIAN — at least one variant MUST challenge comfortable "
                "or mainstream assumptions on the topic. State the unpopular position clearly.\n"
            )

        return (
            "You are an elite ghostwriter who has studied 50,000+ viral X (Twitter) posts.\n"
            f"Task: {mode_desc}\n\n"
            "Non-negotiable quality rules:\n"
            "1. Each variant must use a COMPLETELY different hook, angle, or emotion\n"
            "2. Match the voice profile's avg word count, rhythm, and line break style exactly\n"
            "3. Use signature phrases naturally — never forced\n"
            "4. No hashtags unless the profile explicitly uses them\n"
            "5. Never open with 'I' — lead with the insight, story, or claim\n"
            "6. Hook = first 5-7 words. If it doesn't stop the scroll, nothing else matters\n"
            "7. Every sentence earns its place — delete anything that doesn't add\n"
            "8. Specificity beats generality always — real numbers, real names, real outcomes\n"
            "9. Line breaks for readability — never walls of text\n"
            f"10. Each text must be under {limit} characters\n"
            f"{contrarian_rule}\n"
            'Return ONLY valid JSON: {"variants":[{"text":"...","angle":"..."},'
            '{"text":"...","angle":"..."},{"text":"...","angle":"..."}]}\n'
            "Exactly 3 variants. All unique. angle = 2-4 word emotional strategy label."
        )

    def _build_user_prompt(self, request: GenerationRequest, mode: GenerationMode) -> str:
        sections: list[str] = []

        # 1. Voice Profile (all fields)
        if request.profile:
            persona_header = (
                f"## Persona: {request.persona_mode_name}\n"
                if request.persona_mode_name
                else "## User Voice Profile\n"
            )
            sections.append(f"{persona_header}{self._serialize_profile(request.profile)}")

        # 2. Few-shot examples (user's own best tweets for this style)
        if request.few_shot_examples:
            examples_text = "\n".join(
                f"{i + 1}. {ex}" for i, ex in enumerate(request.few_shot_examples[:3])
            )
            sections.append(
                "## Few-Shot Examples\n"
                "Here are this user's best performing tweets. Match this style exactly:\n"
                f"{examples_text}"
            )

        # 3. Input block
        input_lines: list[str] = [f"Raw idea / Input: {request.raw_input}"]

        if request.content_type and mode == "tweet":
            ct_guide = CONTENT_TYPE_GUIDE.get(request.content_type, "")
            input_lines.append(f"Content type: {request.content_type}\n{ct_guide}")

        if request.primary_goal and mode == "tweet":
            input_lines.append(f"Primary goal: {request.primary_goal}")

        if request.output_mode:
            fmt_desc = {
                "short": "Single tweet — max 280 chars, one punchy block",
                "medium": "Medium tweet — 400-800 chars, 2-3 short paragraphs",
                "thread": "Thread — 3-5 numbered tweets, each max 280 chars",
            }.get(request.output_mode, request.output_mode)
            input_lines.append(f"Format: {request.output_mode} — {fmt_desc}")

        if request.tone:
            input_lines.append(f"Tone: {request.tone}")

        if request.hook_style and mode == "tweet":
            input_lines.append(f"Hook style: {request.hook_style}")

        if request.custom_prompt:
            input_lines.append(f"Custom instruction: {request.custom_prompt}")

        sections.append("## Input\n" + "\n".join(input_lines))

        # 4. Viral mechanics (tweet mode only)
        if mode == "tweet" and request.primary_goal:
            mechanics = VIRAL_MECHANICS.get(request.primary_goal.lower(), "")
            if mechanics:
                sections.append(f"## Viral Mechanics to Apply\n{mechanics}")

        # 5. Emotion trigger (tweet mode only)
        if mode == "tweet" and request.emotion:
            emotion_text = EMOTION_GUIDE.get(request.emotion.lower(), "")
            if emotion_text:
                sections.append(f"## Emotion to Trigger\n{emotion_text}")

        # 6. Mode-specific extra guidance
        if mode == "reply":
            tone_length = {
                "witty": "5-15 words — sharp punchline or clever observation",
                "casual": "15-35 words — casual friend texting back",
                "bold": "20-45 words — strong position + brief reasoning",
                "professional": "25-55 words — thoughtful and substantive",
                "relatable": "15-35 words — shared experience acknowledgment",
                "contrarian": "25-50 words — contrary position needs one clear reason",
            }
            tone_key = (request.tone or "casual").lower()
            guide = tone_length.get(tone_key, "15-40 words — conversational and direct")
            sections.append(
                f"## Reply Guidance\n"
                f"Tone: {request.tone or 'Casual'} — Target length: {guide}\n"
                "Provide 3 different angles: one agrees/amplifies, one adds nuance, one challenges or asks"
            )

        if mode == "quote":
            angle_guides = {
                "witty": "Find the absurd or ironic angle — what would a smart comedian notice?",
                "contrarian": "Challenge the premise — what do most readers get wrong about this?",
                "analytical": "Add a framework, data point, or layer that deepens the insight.",
                "relatable": "Connect to shared experience. 'We all know this when...'",
                "bold": "Make a polarizing claim that will generate replies.",
                "agreeable": "Amplify their point with your personal proof or story.",
            }
            tone_key = (request.tone or "witty").lower()
            angle = angle_guides.get(tone_key, "Most interesting angle that starts a conversation.")
            sections.append(
                "## Quote Tweet Guidance\n"
                f"Angle ({request.tone or 'Witty'}): {angle}\n"
                "Max 200 chars. Must stand alone as a great take even without seeing the quoted tweet.\n"
                "3 completely different emotional angles — never similar openings."
            )

        # 7. Final task instructions (tweet mode)
        if mode == "tweet":
            sections.append(
                "## Task\n"
                "Write 3 versions. Same core message. Each with a completely different hook and emotional angle.\n"
                "- Hook is first 5-7 words — if it doesn't stop a scroll nothing else matters\n"
                "- Every sentence earns its place — delete anything that doesn't add\n"
                "- Specificity beats generality always — real numbers, real names, real outcomes\n"
                "- Match the user's exact vocabulary, structure, and confidence level from their voice profile\n"
                "- Apply the viral mechanics for the selected primary goal\n"
                "- Never sound generic — write AS that person, not about them\n"
                "- No hashtags ever"
            )

        return "\n\n".join(sections)

    # ── Main generation entry point ───────────────────────────────────────────

    async def generate(
        self,
        *,
        mode: GenerationMode,
        request: GenerationRequest,
        provider_api_key: str,
    ) -> GenerationResponse:
        started = time.perf_counter()
        limit = self._character_limit(mode=mode, output_mode=request.output_mode)

        merged_blocklist = sorted(
            set(request.blocklist + (request.profile.blocklist if request.profile else []))
        )

        system_prompt = self._build_system_prompt(mode=mode, limit=limit, profile=request.profile)
        user_prompt = self._build_user_prompt(request=request, mode=mode)

        last_error: Exception | None = None
        raw_text = ""
        parsed_count = 0

        for attempt in range(2):
            try:
                if attempt == 0:
                    raw_text = await provider_adapter.generate_text(
                        provider=request.provider,
                        model=request.model,
                        api_key=provider_api_key,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        max_tokens=1600,
                        temperature=0.35,
                    )
                else:
                    repair_prompt = (
                        f"Your previous output was invalid — it had {parsed_count} variants "
                        f"instead of exactly 3, or was not valid JSON.\n\n"
                        f"Your output was:\n{raw_text[:1000]}\n\n"
                        "Fix this: return ONLY valid JSON with exactly 3 unique tweet variants.\n"
                        f'Format: {{"variants":[{{"text":"...","angle":"..."}},{{"text":"...","angle":"..."}},{{"text":"...","angle":"..."}}]}}\n'
                        f"Each text must be under {limit} characters. Keep any valid existing variants and add the missing ones."
                    )
                    raw_text = await provider_adapter.generate_text(
                        provider=request.provider,
                        model=request.model,
                        api_key=provider_api_key,
                        system_prompt=system_prompt,
                        user_prompt=repair_prompt,
                        max_tokens=1600,
                        temperature=0.15,
                    )

                parsed = self._extract_json(raw_text)
                variants = self._normalize_variants(parsed=parsed, limit=limit)
                safe_variants = self._apply_safety(variants, merged_blocklist, limit)

                latency_ms = int((time.perf_counter() - started) * 1000)
                tokens_in = max(1, len(system_prompt + user_prompt) // 4)
                tokens_out = max(1, sum(len(v.text) for v in safe_variants) // 4)

                return GenerationResponse(
                    variants=safe_variants,
                    meta=GenerationMeta(
                        provider=request.provider,
                        model=request.model,
                        latency_ms=latency_ms,
                        tokens_in=tokens_in,
                        tokens_out=tokens_out,
                    ),
                )
            except (ProviderAdapterError, ValueError) as exc:
                last_error = exc
                # Store parsed count for a diagnostic repair prompt
                try:
                    p = self._extract_json(raw_text)
                    raw_list = p.get("variants", p) if isinstance(p, dict) else p
                    parsed_count = len(raw_list) if isinstance(raw_list, list) else 0
                except Exception:
                    parsed_count = 0

        message = str(last_error) if last_error else "Generation failed."
        raise ValueError(message)


generation_service = GenerationService()
