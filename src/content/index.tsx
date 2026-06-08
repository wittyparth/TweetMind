// ── Content Script Entry Point ──────────────────────────────────────────
import { createRoot, Root } from 'react-dom/client'
import './extractor-runner'
import { TweetComposerPanel } from '../components/TweetComposerPanel'
import { ReplyPanel } from '../components/ReplyPanel'
import { QuotePanel } from '../components/QuotePanel'

console.log('[TweetMind] Content Script Initializing')

// ── Shared State ──────────────────────────────────────────────────────────
let activeMount: { id: string; root: Root; container: HTMLElement } | null = null

// ── Draft.js Text Injection ───────────────────────────────────────────────
// X uses Draft.js. We must simulate a highly realistic 'paste' event to 
// bypass their synthetic event traps and actually modify the input.
function injectTextIntoComposer(text: string, composerRoot: HTMLElement) {
  const dataTransfer = new DataTransfer()
  dataTransfer.setData('text/plain', text)
  
  const pasteEvent = new ClipboardEvent('paste', {
    clipboardData: dataTransfer,
    bubbles: true,
    cancelable: true
  })
  
  // Find the actual contenteditable DraftEditor
  const editor = composerRoot.querySelector('.DraftEditor-root [contenteditable="true"]')
  if (editor) {
    editor.dispatchEvent(pasteEvent)
    
    // Fallback: simulate an input event just in case
    const inputEvent = new Event('input', { bubbles: true })
    editor.dispatchEvent(inputEvent)
  } else {
    console.error('[TweetMind] Native editor not found in this composer')
  }
}

// ── Root UI Unmounter ─────────────────────────────────────────────────────
function cleanupActiveMount() {
  if (activeMount) {
    activeMount.root.unmount()
    activeMount.container.remove()
    activeMount = null
  }
}

// ── DOM Observer ──────────────────────────────────────────────────────────

const observer = new MutationObserver(() => {
  // Twitter's typical toolbar testid is "toolBar" for tweets/replies
  const toolbars = document.querySelectorAll('div[data-testid="toolBar"]')
  
  toolbars.forEach(el => {
    const toolbar = el as HTMLElement
    // If we've already injected a button into this toolbar, skip
    if (toolbar.querySelector('.tm-ai-trigger')) return

    // Determine Context preemptively for the label
    const composerRoot = toolbar.closest('div[data-testid="cellInnerDiv"]') || 
                         toolbar.closest('div[aria-labelledby="modal-header"]') ||
                         toolbar.closest('div[data-testid="tweetTextarea_0"]')?.parentElement?.parentElement

    const modalHeader = document.querySelector('div[aria-labelledby="modal-header"]')?.textContent || ''
    const isReply = !!toolbar.closest('div[data-testid="reply"]') || modalHeader.includes('Reply')
    const isQuote = modalHeader.includes('Quote')

    let label = '✦ AI Compose'
    if (isReply) label = '✦ AI Reply'
    if (isQuote) label = '✦ AI Quote'

    // Create the AI button
    const trigger = document.createElement('button')
    trigger.className = 'tm-btn tm-ai-trigger'
    trigger.innerHTML = label
    trigger.style.marginLeft = '8px'
    trigger.style.backgroundColor = 'rgba(29, 155, 240, 0.1)'
    trigger.style.color = '#1d9bf0'
    trigger.style.fontWeight = '700'
    
    trigger.onclick = (e) => {
      e.stopPropagation()
      e.preventDefault()
      
      // If clicking the current open panel's trigger, just close it
      if (activeMount?.id === toolbar.id) {
        cleanupActiveMount()
        return
      }
      
      cleanupActiveMount()
      
      const container = document.createElement('div')
      // Render INLINE within the composer instead of as an absolute popup
      container.style.width = '100%'
      container.style.marginBottom = '8px'
      container.style.position = 'relative'
      container.style.zIndex = '10' // ensure it stays interactive
      
      // Insert BEFORE the toolbar so it sits between the text area and the media buttons
      toolbar.parentNode?.insertBefore(container, toolbar)
      
      const root = createRoot(container)
      const mountId = Math.random().toString()
      activeMount = { id: mountId, root, container }
      
      // Fetch original tweet text again to be fresh when opened
      let originalTweet = ''

      if (isReply) {
        // For replies: the quoted tweet is usually just above the composer in the modal
        const composerModal = composerRoot?.closest('[role="dialog"]') || document
        const tweetTextNode = composerModal.querySelector('[data-testid="tweetText"]')
        if (tweetTextNode) {
          originalTweet = tweetTextNode.textContent?.trim() || ''
        }

      } else if (isQuote) {
        // For quote tweets: X renders the quoted tweet in a separate card preview.
        // This is NOT inside composerRoot — it's a sibling in the modal.

        // Strategy 1: The standard quotedContent container
        const quotedContentEl = document.querySelector('[data-testid="quotedContent"] [data-testid="tweetText"]')

        // Strategy 2: Any tweetText inside the dialog that is NOT the composer's own textarea
        const dialogEl = composerRoot?.closest('[role="dialog"]') || document
        const allTweetTexts = dialogEl.querySelectorAll('[data-testid="tweetText"]')
        const externalTweetText = Array.from(allTweetTexts).find(
          (el) =>
            !el.closest('[data-testid="tweetTextarea_0"]') &&
            !el.closest('[data-testid="tweetTextarea_0_label"]') &&
            !el.closest('[contenteditable]')
        )

        // Strategy 3: role="link" card inside the modal (X's alternative quote card)
        const quoteLinkCard = dialogEl.querySelector('div[role="link"][data-testid="card.wrapper"] [data-testid="tweetText"]') ||
          dialogEl.querySelector('div[role="link"] [data-testid="tweetText"]')

        const source = quotedContentEl || externalTweetText || quoteLinkCard
        if (source) {
          originalTweet = source.textContent?.trim() || ''
        }
      }
      
      const handleInsert = (text: string) => {
        if (composerRoot) {
          injectTextIntoComposer(text, composerRoot as HTMLElement)
        }
        cleanupActiveMount()
      }

      if (isQuote) {
        root.render(<QuotePanel quotedTweet={originalTweet} onClose={cleanupActiveMount} onInsert={handleInsert} />)
      } else if (isReply) {
        root.render(<ReplyPanel originalTweet={originalTweet} topComments="" onClose={cleanupActiveMount} onInsert={handleInsert} />)
      } else {
        root.render(<TweetComposerPanel onClose={cleanupActiveMount} onInsert={handleInsert} />)
      }
    }
    
    // Append the button into the toolbar (usually next to media icons)
    const mediaRow = toolbar.querySelector('div[role="group"]')
    if (mediaRow) {
      mediaRow.appendChild(trigger)
    } else {
      toolbar.appendChild(trigger)
    }
  })

  // --- Profile Page AI Analysis Button ---
  let targetContainer: HTMLElement | null = null
  const editBtn = document.querySelector('a[data-testid="editProfileButton"]')
  const userActions = document.querySelector('div[data-testid="userActions"]')
  const placementTracking = document.querySelector('div[data-testid="placementTracking"]')

  if (userActions) {
    targetContainer = userActions.parentElement
  } else if (editBtn) {
    targetContainer = editBtn.parentElement
  } else if (placementTracking) {
    targetContainer = placementTracking.parentElement
  }

  if (targetContainer) {
    // Ignore if already injected
    if (targetContainer.querySelector('#tm-analyze-trigger-btn')) return

    // Ensure we are in the primary column (valid profile page)
    if (!targetContainer.closest('div[data-testid="primaryColumn"]')) return

    // Grab username safely from URL
    const parts = window.location.pathname.split('/').filter(Boolean)
    const username = parts[0]
    const invalidPaths = ['home', 'explore', 'notifications', 'messages', 'i', 'settings']
    if (!username || invalidPaths.includes(username.toLowerCase())) return

    const analyzeBtn = document.createElement('button')
    analyzeBtn.id = 'tm-analyze-trigger-btn'
    analyzeBtn.className = 'tm-btn tm-analyze-trigger'
    analyzeBtn.innerHTML = '✦ AI Analyze'
    analyzeBtn.style.marginRight = '8px'
    analyzeBtn.style.backgroundColor = 'rgba(120, 86, 255, 0.1)'
    analyzeBtn.style.color = '#7856ff'
    analyzeBtn.style.fontWeight = '700'
    analyzeBtn.style.border = '1px solid currentColor'

    analyzeBtn.onclick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      
      chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }, () => {
        setTimeout(() => {
           chrome.runtime.sendMessage({ type: 'INIT_ANALYSIS', payload: { username } })
        }, 500)
      })
    }

    // Insert at the front of the action buttons row
    targetContainer.insertBefore(analyzeBtn, targetContainer.firstChild)
  }
})

// Start observing the whole document body
observer.observe(document.body, { childList: true, subtree: true })
