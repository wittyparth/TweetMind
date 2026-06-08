# TweetMind Backend Architecture Plan (FastAPI + Supabase)

## 1. Locked Decisions

- Auth: Supabase JWT verification in FastAPI.
- Billing: postponed until AI backend is stable.
- Queue service: not now; use async FastAPI request handling.
- Rate limiting and usage tracking: yes, use Redis.
- Key storage: yes, securely store user provider keys server-side with revoke/delete support.
- Provider fallback: later phase.

## 2. Backend Core Features (MVP)

1. Generate posts from raw input.
2. Generate replies.
3. Generate quote tweets.
4. Analyze profile style from extracted tweets.
5. Persist and return user voice profile.
6. Enforce daily limits and rate limits.

## 3. End-to-End Product Flow

### Onboarding

1. User sets provider, model, API key, and X username.
2. Frontend marks `pendingInitialAnalysis = true`.
3. When sidepanel opens, frontend auto-triggers analysis.
4. Backend receives analyzed tweets and returns profile JSON.
5. Frontend saves profile and uses it in all generation prompts.

### Refresh profile

- Automatic refresh every 30 days.
- Manual refresh from Settings tab.
- Both use same backend profile-analysis endpoint.

## 4. Canonical LLM Output Shapes (Strict Contracts)

All LLM responses must be validated against strict schemas before returning to frontend.

### 4.1 Generation output (tweet/reply/quote)

```json
{
  "variants": [
    {
      "text": "",
      "angle": "",
      "char_count": 0,
      "safety": {
        "contains_blocked_topic": false,
        "blocked_matches": []
      }
    }
  ],
  "meta": {
    "provider": "openai",
    "model": "gpt-4o-mini",
    "latency_ms": 0,
    "tokens_in": 0,
    "tokens_out": 0
  }
}
```

Validation rules:
- Exactly 3 variants.
- Non-empty text.
- Unique texts (no duplicates).
- Char limits per mode:
  - reply: <= 280
  - quote: <= 280
  - tweet short: <= 280
  - tweet medium/thread: allow larger, based on mode.

### 4.2 Voice profile analysis output

```json
{
  "name": "",
  "bio": "",
  "pinned_tweet": "",
  "structure": {
    "avg_words_per_tweet": 0,
    "line_breaks": "frequent",
    "punctuation": "minimal",
    "tweet_endings": "statement"
  },
  "topics": [],
  "vocabulary": {
    "signature_phrases": [],
    "preferred_lingo": [],
    "avoided_words": []
  },
  "confidence": {
    "hedges_or_bold": "bold",
    "contrarian": true,
    "shares_failures": true
  },
  "engagement_type": "replies",
  "current_build": "",
  "current_learning": "",
  "opinions": [],
  "blocklist": [],
  "style_references": [],
  "goal": ""
}
```

Validation rules:
- `topics`: max 5.
- `signature_phrases`: max 10.
- `preferred_lingo`: max 15.
- Enums enforced for structure/confidence/engagement fields.
- Reject and retry once if JSON invalid.

## 5. Prompt Strategy (Custom Prompt + System Guardrails)

Each endpoint uses:
1. system prompt (contract, style, safety, output JSON shape)
2. product prompt template
3. user custom prompt (optional)
4. voice profile context

For profile analysis use your exact prompt text:
- analyze structure, topics, vocabulary, confidence, engagement type
- quote literal phrases from tweets
- no invention, no generalization

## 6. Data Model (Supabase)

### tables

- `user_settings`
  - user_id (pk, fk auth.users.id)
  - default_provider
  - default_model
  - x_username
  - analysis_tweet_count
  - profile_last_updated_at
  - created_at, updated_at

- `user_provider_keys`
  - id
  - user_id
  - provider
  - encrypted_api_key
  - key_last4
  - is_active
  - created_at, updated_at, revoked_at

- `voice_profiles`
  - user_id (pk)
  - profile_json
  - source_tweet_count
  - version
  - updated_at

- `generation_events`
  - id
  - user_id
  - mode (tweet/reply/quote)
  - provider
  - model
  - prompt_hash
  - response_json
  - tokens_in, tokens_out
  - latency_ms
  - created_at

- `daily_usage`
  - user_id
  - date
  - generation_count
  - tokens_in
  - tokens_out
  - primary key (user_id, date)

## 7. API Endpoints

### auth/session

- `GET /v1/me`
  - returns user identity + plan + settings snapshot.

### keys

- `POST /v1/keys`
  - store encrypted provider key.
- `GET /v1/keys`
  - list providers + masked key status.
- `DELETE /v1/keys/{provider}`
  - revoke/delete key.

### profile

- `GET /v1/profile`
  - merged profile JSON.
- `PUT /v1/profile/manual`
  - update manual 6 fields only.
- `POST /v1/profile/analyze`
  - input: extracted tweets + profile metadata + analysis_tweet_count + custom prompt.
  - output: strict voice profile JSON.

### generation

- `POST /v1/generate/tweet`
- `POST /v1/generate/reply`
- `POST /v1/generate/quote`
  - input: mode context + custom prompt + profile
  - output: strict generation schema above.

### usage

- `GET /v1/usage/today`
  - daily count and remaining limit.

## 8. Redis Responsibilities

1. Rate limit per user and per IP.
2. Sliding window for burst control.
3. Idempotency key cache for retry-safe generation requests.
4. Short-lived provider health counters.

## 9. Security Design

- JWT verification via Supabase JWKS.
- Encrypt provider keys at rest using server-side encryption key (env-managed).
- Never log raw API keys.
- Return masked key metadata only.
- Input schema validation using Pydantic for all routes.
- Prompt injection controls:
  - isolate user custom prompt into constrained section.
  - hard lock output schema in system prompt.

## 10. Edge Cases Checklist

### Generation

- missing profile -> fallback style profile template.
- missing provider key -> clear actionable error.
- invalid model for provider -> 400 with valid model list.
- malformed LLM JSON -> one auto-retry with repair prompt.
- duplicate variants -> regenerate one variant.
- blocked topic detected -> regenerate with blocklist hard constraint.

### Profile analysis

- too few tweets -> return partial profile with confidence note.
- repeated tweets -> de-duplicate by id before prompt.
- analysis_tweet_count > available -> use available and continue.
- extreme long tweets -> truncate safely before prompt packing.

### Platform

- provider timeout -> retry once with timeout budget.
- Redis unavailable -> degrade to strict per-request DB check.
- Supabase transient error -> return retryable error code.

## 11. Frontend Contracts Needed (already started)

1. Settings includes:
- x username
- analysis tweet count
- manual refresh button

2. Analyze tab includes:
- dynamic number of tweets sent to AI after filtering
- profile update after analysis

3. Onboarding includes:
- x username capture
- pending initial analysis trigger

4. Auto refresh behavior:
- trigger analysis after 30 days
- trigger once per day until completed

## 12. Implementation Order

1. FastAPI base app + auth middleware + Redis wiring.
2. Pydantic schemas for generation and profile contracts.
3. Provider adapter layer (OpenAI, Anthropic, Gemini, Groq, OpenRouter).
4. Key vault endpoints and encryption service.
5. Generation endpoints with validation + usage tracking.
6. Profile analysis endpoint with strict schema validation.
7. Usage endpoint + rate limit middleware.
8. Hardening and integration tests.
