// ── Content Script: Extractor Runner ──────────────────────────────────────
// Runs inside the x.com tab. Listens for EXTRACT_* messages from the sidebar.

import type { ExtractorConfig, ExtractedTweet, ProfileStats } from '../lib/extractor'
import { parseTweetNode, passesTweetFilter, parseStatText } from '../lib/extractor'

type ExtractState = 'idle' | 'running' | 'paused' | 'done' | 'error'

let state: ExtractState = 'idle'
let collectedIds = new Set<string>()
let collected: ExtractedTweet[] = []
let profileStats: ProfileStats | null = null
let currentConfig: ExtractorConfig | null = null
let shouldStop = false
let shouldPause = false

// ── Messaging helpers ────────────────────────────────────────────────────

function postProgress(done: boolean, error?: string) {
  chrome.runtime.sendMessage({
    type: 'EXTRACT_PROGRESS',
    payload: {
      tweets: collected,
      total: collected.length,
      done,
      state,
      profileStats,
      error: error ?? null,
    },
  })
}

// ── Sleep utility ────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const randomSleep = (min: number, max: number) => sleep(Math.floor(Math.random() * (max - min)) + min)

// ── Scroll + collect ─────────────────────────────────────────────────────

async function scrollAndCollect(config: ExtractorConfig): Promise<void> {
  const username = config.username.replace('@', '')
  state = 'running'
  collectedIds = new Set()
  collected = []
  shouldStop = false
  shouldPause = false

  // Wait for tweets to appear initially
  await sleep(2000)

  let stuckCount = 0
  const MAX_STUCK = 4 // Fail gracefully if no new tweets after 4 scrolls
  let reachedDateLimit = false

  while (!shouldStop) {
    while (shouldPause) {
      state = 'paused'
      await sleep(500)
      if (shouldStop) break
    }
    if (shouldStop) { state = 'done'; break }
    state = 'running'

    // Collect all tweet articles currently visible
    const articles = document.querySelectorAll('article[data-testid="tweet"]')
    let newFound = 0

    for (const article of Array.from(articles)) {
      const tweet = parseTweetNode(article, username)
      if (!tweet) continue
      if (collectedIds.has(tweet.id)) continue

      // Date boundary check
      if (config.fromDate) {
        const tweetTs = new Date(tweet.date).getTime()
        const fromTs = new Date(config.fromDate).getTime()
        if (tweetTs < fromTs) {
          reachedDateLimit = true
          break
        }
      }

      // Filter check
      if (!passesTweetFilter(tweet, config)) continue

      collectedIds.add(tweet.id)
      collected.push(tweet)
      newFound++
    }

    postProgress(false)

    if (reachedDateLimit || collected.length >= config.limit) {
      state = 'done'
      break
    }

    if (newFound > 0) {
      stuckCount = 0
    } else {
      stuckCount++
      if (stuckCount >= MAX_STUCK) {
        state = 'done'
        break
      }
    }

    // Scroll down (direct robust scroll to bottom like reference script)
    const currentHeight = document.documentElement.scrollHeight
    window.scrollTo(0, document.documentElement.scrollHeight)

    // Determine sleep bounds based on config slider
    const minSleep = Math.max(500, config.scrollDelayMs - 300)
    const maxSleep = config.scrollDelayMs + 600
    await randomSleep(minSleep, maxSleep)

    if (document.documentElement.scrollHeight === currentHeight) {
      // It didn't expand at all
      stuckCount++
    }
  }

  // ── Profile metadata ──
  try {
    const profileName = document.querySelector('[data-testid="UserName"] span:first-child')?.textContent?.trim() || username
    const profileBio = document.querySelector('[data-testid="UserDescription"]')?.textContent?.trim() || ''
    
    let following = 0
    let followers = 0
    document.querySelectorAll('a[href*="/following"], a[href*="/followers"], a[href*="/verified_followers"]').forEach(a => {
      const href = a.getAttribute('href') || ''
      const numSpan = a.querySelector('span[dir="ltr"]') || a.querySelector('span')
      if (numSpan && numSpan.textContent) {
        const num = parseStatText(numSpan.textContent)
        if (href.includes('following')) following = num
        if (href.includes('followers')) followers = num
      }
    })

    profileStats = { name: profileName, bio: profileBio, followers, following }
  } catch (err) {
    console.error('[TweetMind] Failed to parse profile top-level stats:', err)
  }

  state = 'done'
  postProgress(true)
}

// ── Message listener ─────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.type) {
    case 'EXTRACT_START': {
      currentConfig = message.payload as ExtractorConfig
      scrollAndCollect(currentConfig).catch(err => {
        state = 'error'
        postProgress(true, String(err))
      })
      sendResponse({ ok: true })
      break
    }
    case 'EXTRACT_PAUSE': {
      shouldPause = true
      sendResponse({ ok: true })
      break
    }
    case 'EXTRACT_RESUME': {
      shouldPause = false
      sendResponse({ ok: true })
      break
    }
    case 'EXTRACT_STOP': {
      shouldStop = true
      shouldPause = false
      sendResponse({ ok: true })
      break
    }
    case 'EXTRACT_STATUS': {
      sendResponse({ state, count: collected.length })
      break
    }
  }
  return true
})

console.log('[TweetMind] Extractor runner loaded')
