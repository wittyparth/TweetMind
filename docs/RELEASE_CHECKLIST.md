# TweetMind Release Checklist

## Pre-Release Validation

1. Run `npm run check:all` from project root.
2. Confirm extension build artifacts exist in `dist/`.
3. Confirm backend tests are green.

## Security Checks

1. Verify CSP exists in `manifest.config.ts`.
2. Ensure webhook signature verification is active in backend billing router.
3. Verify no secrets are committed (`api_key`, production tokens).

## Product Smoke Checks

1. AI Reply button appears once per tweet.
2. Reply modal opens, regenerates, and closes correctly.
3. Quote composer generation fills composer text.
4. Viral flow enforces 20-char threshold and supports restore.
5. Settings saves provider/model/theme and auth controls function.

## Packaging

1. Bump extension version in manifest.
2. Build with `npm run build`.
3. Zip `dist/` for Web Store upload.

## Backend Deployment

1. Ensure environment variables are configured.
2. Run `uv run pytest -q` in backend before deployment.
3. Deploy backend service and verify `/health` and `/auth/verify`.

## Post-Deployment

1. Install unpacked extension and perform manual smoke test.
2. Monitor telemetry events and backend logs for errors.
3. Tag release commit in git.
