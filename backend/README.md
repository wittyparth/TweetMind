# TweetMind Backend

FastAPI backend scaffold for TweetMind with Supabase JWT auth, Redis-backed rate limits, strict Pydantic contracts, and uv-managed dependencies.

## Quick Start (uv)

1. Create and activate environment:

```bash
uv venv .venv
source .venv/Scripts/activate
```

2. Install dependencies:

```bash
uv sync
```

3. Configure environment:

```bash
cp .env.example .env
```

4. Run API:

```bash
uv run uvicorn tweetmind_backend.main:app --reload --port 8000
```

## Notes

- Supabase auth is enabled by default. Use `TWEETMIND_DEV_AUTH_BYPASS=true` only for local testing.
- Redis is optional in development. If unavailable, in-memory fallback is used for rate limiting and usage counters.
- Provider adapters are scaffolded via generation service contract and can be wired provider-by-provider next.