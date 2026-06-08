# TweetMind Chrome Extension — Complete Build Spec

## Overview

A Chrome extension that helps users grow on X by generating AI-powered replies, quote tweets, and viral posts — all deeply personalized to their unique voice and style.

---

## Architecture

```
Chrome Extension (React + Vite + Tailwind)
          ↓
Content Script — injects buttons into X DOM
          ↓
Background Service Worker — handles API calls, DOM interception
          ↓
FastAPI Backend (Railway)
          ↓
Supabase — auth, user data, plan management
          ↓
LLM Router — Claude / OpenAI / Gemini / Groq / OpenRouter
```

---

## Tech Stack

### Extension
- **React + Vite** — UI is complex enough (modals, panels, settings, profile, theme toggle) that Vanilla JS becomes unmanageable fast. React gives component reusability, state management, and clean rendering.
- **Tailwind CSS** — utility-first, easy dark/light mode with `dark:` variants
- **Shadcn/ui** — for all UI components (cards, buttons, inputs, tabs, toggles) — consistent, accessible, beautiful
- **Manifest V3** — required for Chrome extensions
- **Chrome APIs** — `storage.local`, `tabs`, `runtime`, `webRequest`

### Backend
- **FastAPI** — you already know it deeply
- **Supabase** — auth (Google OAuth + email), database, JWT verification
- **Railway** — deployment, connects directly to GitHub
- **Stripe or Lemon Squeezy** — payments and plan management

---

## Feature 1 — AI Reply

### Where It Appears
- A small **"✦ AI"** button injected next to the reply icon on every tweet
- Visible on tweet hover only — keeps feed clean
- Uses MutationObserver to re-inject on feed updates without duplication

### Trigger Flow
1. User hovers tweet → "✦ AI" button appears
2. User clicks button
3. Extension checks:
   - Is API key saved? If not → show setup prompt
   - Is user on feed or thread page?
     - **Thread page** → auto-extract top 5 comments by likes from DOM
     - **Feed page** → show "Load comments for deeper context" toggle (off by default)
4. Extension scrapes tweet text + media description if present
5. Sends to backend → LLM generates 3 reply variants
6. Modal renders inline below the tweet

### The Modal UI
- Appears **inline directly below the tweet** — not a popup, not a sidebar
- Never covers the original tweet
- If modal would render off-screen → auto flips to render above the tweet
- Skeleton loading cards while generating — never blank
- Three variant cards stacked vertically, each showing:
  - Full reply text
  - Emotional angle label (e.g. "Contrarian", "Relatable", "Insightful")
  - **Copy** button
  - **Reply** button → auto-fills X reply composer
  - Character count
- **Pin icon** top right — when pinned, modal stays open even on scroll or outside click
- **Regenerate** button at bottom — generates 3 fresh variants without closing modal
- **Mode toggle** — REPLY / QUOTE TWEET — switches output style
- **Custom prompt field** — optional, user can add "make it funny" or "mention my project" before generating
- ESC closes modal if unpinned
- Clicking outside closes modal if unpinned

### Edge Cases
| Scenario | Solution |
|---|---|
| User closes modal accidentally | Small "✦ Last reply" ghost button stays on that tweet — one click reopens with same variants |
| Two modals open at once | Second modal opening closes the first automatically |
| API call fails | Error card with retry button — never blank modal |
| No API key set | Modal opens but shows "Set up your API key" card with direct link to settings |
| Feed refreshes / new tweets load | MutationObserver re-injects buttons without duplicating |
| Slow connection | Skeleton cards appear immediately — never make user stare at nothing |
| User is on thread page | Auto-extract top 5 comments, include in prompt automatically |
| User is on feed | Show "Load comments" toggle — off by default |
| Tweet has media | Content script extracts alt text or media type and includes in prompt |
| Tweet is in another language | Detect language, reply in same language |

---

## Feature 2 — AI Quote Tweet

### Where It Appears
- When user clicks native Repost button → repost composer opens
- Extension detects composer opening via MutationObserver
- **"✦ Generate Quote"** button appears inside composer above text field

### Trigger Flow
1. User clicks Repost on any tweet
2. Native composer opens
3. "✦ Generate Quote" button appears
4. User clicks → extension reads original tweet text
5. Sends to backend → LLM generates 3 quote variants
6. 3 selectable cards render inside the composer

### The Composer UI
- Cards render inside the native composer — not a separate modal
- Each card shows full quote text + emotional angle label
- User clicks a card → auto-fills composer text field
- User can edit before posting
- **Regenerate** button for fresh variants
- **Custom prompt field** — optional context before generating

### Edge Cases
| Scenario | Solution |
|---|---|
| User closes composer before variants load | Cancel the API call, clean up |
| User clicks a card then wants a different one | Just click another card — field updates instantly |
| Composer DOM changes on X update | MutationObserver watches for composer specifically |

---

## Feature 3 — Raw Tweet to Viral

### Where It Appears
- Inside the native X tweet composer
- **"✦ Make it Viral"** button appears below the text area when user has typed at least 20 characters

### Trigger Flow
1. User types raw idea in composer
2. "✦ Make it Viral" button activates
3. User clicks → format selector appears (Short 280 / Medium 500-800 / Long thread)
4. User picks format → sends to backend
5. Returns 3 viral variants in a modal above the composer

### The Modal UI
- Renders above the composer — never covers what they typed
- 3 variant cards each with different hook and emotional angle
- User clicks one → replaces composer text
- Can still edit after
- Original raw text preserved — "Back to original" button

### Edge Cases
| Scenario | Solution |
|---|---|
| User accidentally replaces their text | "Back to original" button always visible after replacement |
| Composer closes while loading | Cancel API call, clean up |
| Text under 20 chars | Button stays disabled with tooltip "Write a bit more first" |

---

## User Voice Profile

### Auto-Extraction Flow
On first setup and every 30 days automatically:

1. Extension opens user's X profile in background tab
2. Scrapes latest 200 tweets
3. Scores each tweet:
```
Score = (likes × 3) + (reposts × 5) + (replies × 4) + (bookmarks × 2)
Recency boost = if posted in last 30 days → score × 1.3
```
4. Takes top 15 by score
5. Sends to LLM with extraction prompt
6. Saves extracted profile to Chrome local storage + Supabase

### Voice Extraction Prompt
```
Analyze these 15 tweets from a single user and extract ONLY:

1. STRUCTURE
- Average words per tweet
- Line break usage pattern
- Punctuation style
- How they end tweets (question / statement / CTA)

2. TOPICS
- Top 5 recurring subjects
- Tools and technologies mentioned most
- Problems they repeatedly discuss

3. VOCABULARY
- Unique phrases they repeat
- Preferred lingo (exact words)
- Words they clearly avoid

4. CONFIDENCE LEVEL
- Do they hedge or state boldly
- Contrarian or agreeable
- Share failures or only wins

5. ENGAGEMENT TYPE
- Which tweets got most replies (controversial or relatable)
- Which got most reposts (shareable insight)
- Which got most likes (emotional resonance)
- What does their audience respond to most

Return as clean JSON. Be specific and literal.
Quote their actual words and phrases where relevant.
Do not generalize. Do not invent.

Tweets: [TOP 15 TWEETS]
```

### Manual Profile Fields
Shown in Profile tab of extension popup — 6 fields only:

```
1. What are you currently building? (free text)
2. What are you currently learning? (free text)
3. Your strongest opinions on tech/AI/building (3-5 bullets)
4. Topics you never want to post about (blocklist)
5. Accounts whose style you admire (for reference)
6. Your goal on X (grow audience / find clients / build in public / network)
```

### Voice Profile JSON Structure
```json
{
  "name": "",
  "bio": "",
  "pinned_tweet": "",
  "structure": {
    "avg_words_per_tweet": 0,
    "line_breaks": "frequent/rare",
    "punctuation": "minimal/standard",
    "tweet_endings": "question/statement/CTA"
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
  "engagement_type": "replies/reposts/likes",
  "current_build": "",
  "current_learning": "",
  "opinions": [],
  "blocklist": [],
  "style_references": [],
  "goal": ""
}
```

### Profile Refresh Logic
- Auto refresh every 30 days
- Manual refresh button in settings
- Change detection — if engagement pattern shifts → notification "Your style seems to have evolved. Refresh your profile?"

---

## Prompts

### Prompt 1 — Reply & Quote
```
## User Voice Profile
Name: [NAME]
Niche: [TOPICS]
Structure: [STRUCTURE]
Vocabulary: [SIGNATURE PHRASES + LINGO]
Confidence: [CONFIDENCE LEVEL]
Engagement type: [WHAT THEIR AUDIENCE RESPONDS TO MOST]
Current build: [CURRENT BUILD]
Current learning: [CURRENT LEARNING]
Opinions: [KEY OPINIONS]

## Context
Original post: [TWEET TEXT + media description if any]
Top comments: [TOP 5 COMMENTS BY LIKES — use to find angles not already covered]
Mode: [REPLY / QUOTE TWEET]
Custom prompt: [USER'S OPTIONAL INSTRUCTION]

## Task
Generate 3 ready-to-post reactions. Each must have a completely different emotional angle.
- Max 8 words each (ideally 3–6)
- Style: instant reaction — funny, skeptical, relatable, or insightful twist
- Use current lingo naturally: "bruh", "skill issue", "cooked", "straight facts", "not fake 😭", "this era is insane", "bro what", "yepp", "LMAO"
- Sound like a quick text from a dev friend who actually ships
- Check top comments — never repeat an angle already said, find the gap
- If REPLY: write as direct response to author
- If QUOTE: write as standalone reaction for your own audience
- Reflect the user's voice, vocabulary and opinions naturally
- NEVER explain, NEVER use hashtags, NEVER write more than 8 words

Output ONLY 3 numbered reactions. Nothing else.
```

### Prompt 2 — Raw to Viral
```
## User Voice Profile
Name: [NAME]
Niche: [TOPICS]
Structure: [STRUCTURE]
Vocabulary: [SIGNATURE PHRASES + LINGO]
Confidence: [CONFIDENCE LEVEL]
Opinions: [KEY OPINIONS]
Current build: [CURRENT BUILD]

## Input
Raw idea: [RAW TEXT]
Format: [SHORT 280 / MEDIUM 500-800 / LONG thread]
Custom prompt: [USER'S OPTIONAL INSTRUCTION]

## Task
Turn the raw input into 3 viral-ready X posts, each with a different hook and emotional angle. Same core message, completely different entry points.

- Hook (first 5-7 words): bold claim, curiosity gap, "just shipped", unpopular opinion, or question
- Structure: short scannable sentences, line breaks for readability
- Use dev lingo naturally where it fits the user's style
- Make it personal and specific — real outcomes, real numbers, real story
- End with subtle CTA or question to spark replies
- Reflect the user's exact structure, vocabulary and confidence level
- Add [add meme/video here] only if it would genuinely help

Output ONLY 3 numbered tweet texts. Nothing else.
```

---

## Top Comments Extraction

### On Thread Page
Content script reads comments directly from DOM:
```javascript
// Extract comments, sort by likes, take top 5
const comments = Array.from(document.querySelectorAll('[data-testid="tweet"]'))
  .map(tweet => ({
    text: tweet.querySelector('[data-testid="tweetText"]')?.innerText,
    likes: parseInt(tweet.querySelector('[data-testid="like"] span')?.innerText || 0)
  }))
  .sort((a, b) => b.likes - a.likes)
  .slice(0, 5)
```

### On Feed Page
- Show "Load comments for deeper context" toggle
- Off by default
- When toggled on → open tweet thread in background tab, scrape, close tab, return data

---

## API Key & Provider Setup

### Supported Providers
- Claude (Anthropic)
- OpenAI
- Gemini (Google)
- Groq
- OpenRouter (access to all models)

### Setup Flow
1. First install → onboarding page opens automatically
2. User selects their provider from dropdown
3. Pastes API key
4. Selects model from that provider's model list
5. Saved to Chrome local storage — never sent anywhere except directly to the provider
6. Settings page allows updating key and switching provider anytime

### Key Storage
```javascript
chrome.storage.local.set({
  provider: "anthropic",
  model: "claude-sonnet-4-20250514",
  api_key: "sk-..."
})
```

---

## Auth & Backend

### Auth Flow
1. User clicks "Sign in with Google" in extension popup
2. Supabase Google OAuth opens in new tab
3. JWT token returned, stored in Chrome local storage
4. Every backend request sends JWT in Authorization header
5. FastAPI verifies JWT via Supabase on every request

### Plan Management
```
Free plan: 20 AI generations per day
Pro plan: unlimited + priority speed + style customization
```

Stripe webhook → FastAPI endpoint → updates `is_pro` flag in Supabase

---

## UI Design

### Theme
- Follows system preference by default (dark/light)
- Manual toggle in settings overrides system preference
- Saved to Chrome local storage

### Design Principles
- Dark theme matches X's native dark mode exactly
- All injected buttons use X's existing icon style — subtle, native feeling
- Modals are inline — never jarring overlays
- Shadcn/ui components throughout for consistency
- Skeleton loading states everywhere — never blank screens
- Every destructive or irreversible action has a confirmation

### Extension Popup
Two tabs:
- **Profile** — voice profile, auto-extracted data, manual fields, refresh button
- **Settings** — API key, provider, model, theme toggle, usage stats

---

## Build Order

1. Project setup — React + Vite + Tailwind + Shadcn + Manifest V3
2. API key onboarding page — provider selection, key input, save to storage
3. Content script — MutationObserver, tweet detection, button injection
4. AI Reply modal — skeleton loading, 3 variant cards, copy/reply buttons, pin, regenerate
5. Quote tweet injection — composer detection, quote card UI
6. Raw tweet to viral — composer detection, format selector, variant modal
7. Voice profile extraction — scraping, scoring, LLM extraction, storage
8. Extension popup — Profile tab + Settings tab
9. Supabase auth — Google OAuth, JWT storage
10. FastAPI backend — JWT verification, LLM routing, plan checking
11. Stripe integration — webhooks, plan updates
12. Dark/light mode — system detection + manual toggle
13. Edge case handling — all scenarios from spec
14. Polish — animations, micro-interactions, loading states
15. Chrome Web Store submission

---

## File Structure

```
tweetmind/
├── src/
│   ├── content/
│   │   ├── index.ts          — content script entry
│   │   ├── observer.ts       — MutationObserver logic
│   │   ├── injector.ts       — button injection
│   │   └── scraper.ts        — tweet + comment extraction
│   ├── background/
│   │   └── service-worker.ts — API calls, auth token management
│   ├── popup/
│   │   ├── App.tsx           — popup root
│   │   ├── ProfileTab.tsx    — voice profile UI
│   │   └── SettingsTab.tsx   — API key, theme, provider
│   ├── components/
│   │   ├── ReplyModal.tsx    — 3 variant cards modal
│   │   ├── QuoteCards.tsx    — quote tweet cards in composer
│   │   ├── ViralModal.tsx    — raw to viral modal
│   │   ├── SkeletonCard.tsx  — loading state
│   │   └── ErrorCard.tsx     — error + retry UI
│   ├── lib/
│   │   ├── llm.ts            — LLM provider router
│   │   ├── prompts.ts        — all prompt templates
│   │   ├── profile.ts        — voice profile logic
│   │   └── storage.ts        — Chrome storage helpers
│   └── styles/
│       └── globals.css
├── backend/
│   ├── main.py
│   ├── routers/
│   │   ├── ai.py             — LLM call endpoints
│   │   ├── auth.py           — JWT verification
│   │   └── billing.py        — Stripe webhooks
│   ├── services/
│   │   ├── llm_router.py     — provider routing logic
│   │   └── supabase.py       — DB operations
│   └── models/
│       └── schemas.py
├── manifest.json
├── vite.config.ts
└── README.md
```

---

## What to Hand to AI Coding Agent

Hand this entire document. Start with step 1 of build order and go sequentially. Never skip steps. Each step should be fully working before moving to the next.
