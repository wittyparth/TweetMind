# TweetMind

TweetMind is an AI-powered Chrome extension for writing tweets, replies, and quote tweets on X. It includes a side panel UI, content-script helpers that inject actions directly into X compose flows, and a FastAPI backend for Supabase-authenticated API calls, secure provider key storage, usage tracking, and profile analysis.

## What’s in this repo

- Chrome extension UI built with React, TypeScript, Vite, and Tailwind.
- Content script integration for X compose and profile pages.
- Background service worker for side panel control, scraping flows, and downloads.
- FastAPI backend in `backend/` for auth, generation, profile, history, keys, personas, and usage endpoints.
- Supabase-backed persistence and Redis-backed rate limiting on the backend.

## Core features

- Generate tweets, replies, and quote tweets from raw input.
- Analyze an X profile to build a voice profile.
- Store and revoke provider API keys securely on the server.
- Track daily usage and generation history.
- Surface a side panel and on-page actions while browsing X.

## Repository layout

- `src/` - extension source code
- `manifest.json` - Chrome extension manifest
- `sidepanel.html` / `onboarding.html` - extension entry pages
- `backend/` - FastAPI backend and Supabase schema/migrations
- `scripts/` - build helpers
- `build_output*.txt` - build logs from previous runs

## Prerequisites

- Node.js 18 or newer
- A Chrome-based browser for loading the unpacked extension
- Python 3.11+ for the backend
- `uv` for backend dependency management
- Supabase and Redis for the full backend experience

## Frontend setup

1. Install dependencies:

```bash
npm install
```

2. Create a local environment file at the repo root and set the extension variables:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=
VITE_SUPABASE_EMAIL_REDIRECT_TO=
```

3. Build the extension:

```bash
npm run build
```

The build writes the unpacked extension to `dist/`, including the copied `manifest.json`.

4. Load `dist/` as an unpacked extension in Chrome.

## Backend setup

The backend lives in `backend/` and uses `uv`.

1. Install dependencies:

```bash
cd backend
uv sync
```

2. Create a backend `.env` file and configure the `TWEETMIND_` settings:

```bash
TWEETMIND_SUPABASE_URL=
TWEETMIND_SUPABASE_JWT_AUDIENCE=authenticated
TWEETMIND_SUPABASE_JWKS_URL=
TWEETMIND_SUPABASE_ISSUER=
TWEETMIND_SUPABASE_SERVICE_ROLE_KEY=
TWEETMIND_REDIS_URL=redis://localhost:6379/0
TWEETMIND_ENCRYPTION_KEY=
TWEETMIND_DEV_AUTH_BYPASS=false
```

3. Run the API:

```bash
uv run uvicorn tweetmind_backend.main:app --reload --port 8000
```

The health check is available at `GET /health`.

## API surface

The backend exposes versioned routes under `/v1` for:

- `GET /v1/me`
- key storage and revocation
- profile fetch and analysis
- tweet, reply, and quote generation
- generation history
- usage tracking
- personas

## Notes

- The extension expects Supabase auth to be configured for sign-in.
- If `VITE_API_BASE_URL` is unset, secure server-side key storage and backend-backed generation flows are disabled.
- Redis is used for rate limiting and usage tracking, but the backend includes fallbacks for local development.

## Backend details

For backend-specific architecture notes and endpoint details, see `backend/README.md` and `backend_architecture_plan.md`.