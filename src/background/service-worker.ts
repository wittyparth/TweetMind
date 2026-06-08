// Background service worker — TweetMind
// Opens side panel on extension icon click and handles cross-script messaging

chrome.action.onClicked.addListener((tab) => {
  if (tab.id) {
    chrome.sidePanel.open({ tabId: tab.id })
  }
})

// Set side panel to open on x.com / twitter.com only
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    const isX = tab.url.includes('x.com') || tab.url.includes('twitter.com')
    chrome.sidePanel.setOptions({
      tabId,
      path: 'sidepanel.html',
      enabled: isX,
    })
  }
})

let scrapeTabId: number | null = null

// ── Message router ─────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {

  // Open side panel (from content script)
  if (message.type === 'OPEN_SIDE_PANEL') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.sidePanel.open({ tabId: tabs[0].id })
      }
    })
    sendResponse({ ok: true })
    return true
  }

  // Handle EXTRACT_START separately to open a new tab
  if (message.type === 'EXTRACT_START') {
    startScrape(message, sendResponse)
    return true
  }

  if (['EXTRACT_PAUSE', 'EXTRACT_RESUME', 'EXTRACT_STOP', 'EXTRACT_STATUS'].includes(message.type)) {
    if (scrapeTabId) {
      try {
        chrome.tabs.sendMessage(scrapeTabId, message, sendResponse)
      } catch (err) {
        sendResponse({ ok: false, error: 'Scrape tab closed or unresponsive' })
      }
    } else {
      sendResponse({ ok: false, error: 'No active scrape tab' })
    }
    return true
  }

  // Forward EXTRACT_PROGRESS from content script → side panel
  if (message.type === 'EXTRACT_PROGRESS') {
    // Broadcast to all extension pages (sidepanel)
    try {
      chrome.runtime.sendMessage(message)
    } catch {
      // Sidepanel may not be open — ignore
    }
    sendResponse({ ok: true })
    return true
  }

  // Download media files
  if (message.type === 'EXTRACT_DOWNLOAD_MEDIA') {
    const { items } = message.payload as { items: Array<{ url: string; filename: string }> }
    let completed = 0
    const total = items.length

    if (total === 0) {
      sendResponse({ ok: true, count: 0 })
      return true
    }

    items.forEach(item => {
      chrome.downloads.download({ url: item.url, filename: item.filename, conflictAction: 'uniquify' }, () => {
        completed++
        if (completed === total) sendResponse({ ok: true, count: total })
      })
    })
    return true
  }

  return true
})

// ── Start scrape helper ───────────────────────────────────────────────────
async function startScrape(message: any, sendResponse: any) {
  const username = (message.payload?.username || '').replace('@', '')
  const targetUrl = `https://x.com/${username}`

  try {
    const tab = await chrome.tabs.create({ url: targetUrl, active: true })
    if (!tab.id) throw new Error('Could not create tab')
    scrapeTabId = tab.id

    // Wait for tab to finish loading
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Tab load timeout')), 30000)

      if (tab.status === 'complete') {
        clearTimeout(timeout)
        resolve()
        return
      }

      const listener = (id: number, changeInfo: chrome.tabs.TabChangeInfo) => {
        if (id === tab.id && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener)
          clearTimeout(timeout)
          resolve()
        }
      }
      chrome.tabs.onUpdated.addListener(listener)
    })

    // Send the begin message
    chrome.tabs.sendMessage(tab.id, message, sendResponse)

  } catch (err: any) {
    sendResponse({ ok: false, error: err.message })
  }
}
