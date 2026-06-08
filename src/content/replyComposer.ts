import { generateVariants } from '../lib/llm'
import { retryWithJitter } from '../lib/retry'
import { trackEvent } from '../lib/telemetry'

type ReplyTone = 'natural' | 'professional' | 'friendly' | 'confident' | 'witty'

type AttachReplyComposerOptions = {
  composer: Element
  generate?: (input: { text: string; customPrompt?: string }) => Promise<string[]>
}

type ReplyComposerCleanup = () => void

const REPLY_AI_ROOT_ATTR = 'data-tweetmind-reply-ai-root'
const REPLY_AI_BUTTON_ATTR = 'data-tweetmind-reply-ai-generate'
const REPLY_AI_PROMPT_ATTR = 'data-tweetmind-reply-ai-prompt'
const REPLY_AI_TONE_ATTR = 'data-tweetmind-reply-ai-tone'
const REPLY_AI_STATUS_ATTR = 'data-tweetmind-reply-ai-status'
const REPLY_AI_CONTAINER_ATTR = 'data-tweetmind-reply-ai-container'
const REPLY_AI_VARIANTS_ATTR = 'data-tweetmind-reply-ai-variants'

function isTweetDetailsPage(): boolean {
  return /\/status\/\d+/.test(window.location.pathname)
}

function findComposerRootFromInput(input: Element): Element | null {
  let current: Element | null = input
  let depth = 0
  console.log('[REPLY COMPOSER] findComposerRootFromInput: starting traversal from', input.tagName, input.getAttribute('data-testid'))
  
  while (current && current !== document.body) {
    depth++
    
    if (current.matches('form') || current.matches('[role="dialog"]')) {
      console.log('[REPLY COMPOSER] Found form/dialog at depth', depth, current.tagName)
      const hasInput = Boolean(current.querySelector('[data-testid="tweetTextarea_0"], textarea[data-testid="tweetTextarea_0"]'))
      const hasPostButton = Boolean(current.querySelector('[data-testid="tweetButtonInline"]'))
      const hasToolbar = Boolean(current.querySelector('[data-testid="toolBar"]'))
      console.log('[REPLY COMPOSER] Checks - hasInput:', hasInput, 'hasPostButton:', hasPostButton, 'hasToolbar:', hasToolbar)
      if (hasInput && hasPostButton) {
        if (hasToolbar) {
          console.log('[REPLY COMPOSER] ✓ FOUND COMPOSER at depth', depth)
          return current
        }
      }
    }

    const hasInput = Boolean(current.querySelector(':scope [data-testid="tweetTextarea_0"], :scope textarea[data-testid="tweetTextarea_0"]'))
    const hasToolbar = Boolean(current.querySelector(':scope [data-testid="toolBar"]'))
    const hasPostButton = Boolean(current.querySelector('[data-testid="tweetButtonInline"]'))
    if (hasInput && hasToolbar && hasPostButton) {
      console.log('[REPLY COMPOSER] ✓ FOUND COMPOSER (generic check) at depth', depth)
      return current
    }

    current = current.parentElement
  }

  console.log('[REPLY COMPOSER] ✗ NO COMPOSER FOUND after traversing', depth, 'levels')
  return null
}

function findReplyComposers(): Element[] {
  const roots = new Set<Element>()
  const inputs = document.querySelectorAll('[data-testid="tweetTextarea_0"][contenteditable="true"], textarea[data-testid="tweetTextarea_0"]')
  console.log('[REPLY COMPOSER] Looking for inputs with selector [data-testid="tweetTextarea_0"]...')
  console.log('[REPLY COMPOSER] Found', inputs.length, 'matching inputs')
  
  inputs.forEach((node, idx) => {
    console.log(`[REPLY COMPOSER] Input ${idx + 1}:`, {
      tag: node.tagName,
      contenteditable: node.getAttribute('contenteditable'),
      testid: node.getAttribute('data-testid'),
    })
    const root = findComposerRootFromInput(node)
    if (root) {
      console.log(`[REPLY COMPOSER] Composer root found for input ${idx + 1}`)
      roots.add(root)
    } else {
      console.log(`[REPLY COMPOSER] NO composer root found for input ${idx + 1}`)
    }
  })

  console.log('[REPLY COMPOSER] Total composers found:', roots.size)
  return [...roots]
}

function getReplyPanelContainer(composer: Element): Element {
  // Keep only one active panel container in the document to avoid bleed into adjacent tweet cards.
  document.querySelectorAll(`[${REPLY_AI_CONTAINER_ATTR}]`).forEach((node) => {
    if (!composer.contains(node)) {
      console.log('[REPLY COMPOSER] Removing stale container outside current composer')
      node.remove()
    }
  })

  const existing = composer.querySelector(`[${REPLY_AI_CONTAINER_ATTR}]`)
  if (existing) {
    console.log('[REPLY COMPOSER] Container already exists, reusing')
    return existing
  }

  console.log('[REPLY COMPOSER] Creating new container')
  const container = document.createElement('div')
  container.setAttribute(REPLY_AI_CONTAINER_ATTR, 'true')
  container.style.cssText = [
    'width: 100%',
    'max-width: 100%',
    'min-width: 0',
    'box-sizing: border-box',
    'margin-top: 10px',
    'margin-bottom: 10px',
    'position: relative',
    'display: block',
    'clear: both',
    'overflow: visible',
  ].join(';')

  const toolbar = composer.querySelector('[data-testid="toolBar"]')
  console.log('[REPLY COMPOSER] Toolbar found:', !!toolbar)
  if (toolbar) {
    console.log('[REPLY COMPOSER] Inserting container before toolbar')
    toolbar.insertAdjacentElement('beforebegin', container)
  } else {
    console.log('[REPLY COMPOSER] No toolbar found, appending to composer')
    composer.appendChild(container)
  }

  console.log('[REPLY COMPOSER] Container created and mounted')
  return container
}

function findComposerInput(composer: Element): HTMLTextAreaElement | null {
  const direct = composer.querySelector('[data-testid="tweetmind-composer-input"]')
  if (direct instanceof HTMLTextAreaElement) {
    return direct
  }

  const fallback = composer.querySelector('textarea')
  return fallback instanceof HTMLTextAreaElement ? fallback : null
}

function findComposerEditable(composer: Element): HTMLElement | null {
  const rich = composer.querySelector('div[data-testid="tweetTextarea_0"][contenteditable="true"]')
  if (rich instanceof HTMLElement) {
    return rich
  }

  const fallback = composer.querySelector('[contenteditable="true"]')
  return fallback instanceof HTMLElement ? fallback : null
}

function setComposerText(composer: Element, value: string): boolean {
  const editable = findComposerEditable(composer)
  if (editable) {
    console.log('[REPLY COMPOSER] Attempting to set text on contenteditable element')
    console.log('[REPLY COMPOSER] Target element:', editable.tagName, editable.className, editable.getAttribute('data-testid'))
    console.log('[REPLY COMPOSER] Text to insert:', value.substring(0, 100) + (value.length > 100 ? '...' : ''))
    
    editable.focus()

    // Strategy 1: Direct textContent assignment (simplest, mirrors viral.ts approach)
    try {
      console.log('[REPLY COMPOSER] Strategy 1: Direct textContent assignment')
      editable.textContent = value
      editable.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          inputType: 'insertText',
          data: value,
        }),
      )
      editable.dispatchEvent(new Event('change', { bubbles: true }))
      console.log('[REPLY COMPOSER] ✓ Text inserted successfully via textContent')
      return true
    } catch (e) {
      console.log('[REPLY COMPOSER] Strategy 1 failed:', e)
    }

    // Strategy 2: Use insertText (if textContent didn't work)
    try {
      const selection = window.getSelection()
      if (selection) {
        selection.removeAllRanges()
        const replaceRange = document.createRange()
        replaceRange.selectNodeContents(editable)
        selection.addRange(replaceRange)
      }

      console.log('[REPLY COMPOSER] Strategy 2: execCommand insertText')
      const success = document.execCommand('insertText', false, value)
      if (success) {
        editable.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            inputType: 'insertText',
            data: value,
          }),
        )
        console.log('[REPLY COMPOSER] ✓ Text inserted successfully via execCommand')
        return true
      }
    } catch (e) {
      console.log('[REPLY COMPOSER] Strategy 2 failed:', e)
    }

    return false
  }

  // Fallback: Try textarea if contenteditable not found
  const input = findComposerInput(composer)
  if (input) {
    console.log('[REPLY COMPOSER] Using textarea fallback')
    console.log('[REPLY COMPOSER] Target input:', input.name, input.id, input.getAttribute('data-testid'))
    input.focus()
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    console.log('[REPLY COMPOSER] ✓ Text inserted into textarea')
    return true
  }

  console.log('[REPLY COMPOSER] ✗ Could not find any composer input (contenteditable or textarea)')
  return false
}

function getPrimaryTweetText(): string {
  const statusId = window.location.pathname.match(/\/status\/(\d+)/)?.[1]
  if (!statusId) {
    return ''
  }

  const anchor = document.querySelector(`a[href*="/status/${statusId}"]`)
  const article = anchor?.closest('[data-testid="tweet"]') ?? document.querySelector('[data-testid="tweet"]')
  const text = article?.querySelector('[data-testid="tweetText"]')?.textContent
  return text?.trim() ?? ''
}

function buildReplyPrompt(optionalPrompt: string, tone: ReplyTone): string {
  const toneDirective = `Tone: ${tone}.`
  if (!optionalPrompt.trim()) {
    return toneDirective
  }

  return `${toneDirective} ${optionalPrompt.trim()}`
}

export function attachReplyComposerAi(options: AttachReplyComposerOptions): ReplyComposerCleanup {
  const { composer } = options
  const generate =
    options.generate ?? ((input: { text: string; customPrompt?: string }) => generateVariants({ mode: 'reply', ...input }))

  console.log('[REPLY COMPOSER] attachReplyComposerAi called', { composer: composer.toString().substring(0, 50) })

  if (composer.querySelector(`[${REPLY_AI_ROOT_ATTR}]`)) {
    console.log('[REPLY COMPOSER] Panel already exists, returning cleanup')
    return () => {
      composer.querySelector(`[${REPLY_AI_ROOT_ATTR}]`)?.remove()
    }
  }

  const host = document.createElement('div')
  host.setAttribute(REPLY_AI_ROOT_ATTR, 'true')
  host.style.cssText = [
    'margin-top: 10px',
    'margin-bottom: 10px',
    'width: 100%',
    'max-width: 100%',
    'min-width: 0',
    'box-sizing: border-box',
    'padding: 12px',
    'border: 1px solid #2f3336',
    'border-radius: 14px',
    'background: #16181c',
    'display: flex',
    'flex-direction: column',
    'gap: 10px',
    'position: relative',
    'z-index: 100',
  ].join(';')

  console.log('[REPLY COMPOSER] Host div created')

  const title = document.createElement('div')
  title.textContent = 'AI Reply Assistant'
  title.style.cssText = 'width: 100%; font-size: 12px; font-weight: 600; color: #e7e9ea;'

  const promptInput = document.createElement('input')
  promptInput.type = 'text'
  promptInput.placeholder = 'Optional prompt for reply'
  promptInput.setAttribute(REPLY_AI_PROMPT_ATTR, 'true')
  promptInput.style.cssText =
    'width: 100%; border: 1px solid #2f3336; background: #000; color: #e7e9ea; border-radius: 10px; padding: 9px 10px; font-size: 12px; box-sizing: border-box;'

  const toneSelect = document.createElement('select')
  toneSelect.setAttribute(REPLY_AI_TONE_ATTR, 'true')
  toneSelect.style.cssText =
    'width: 100%; border: 1px solid #2f3336; background: #000; color: #e7e9ea; border-radius: 10px; padding: 9px 10px; font-size: 12px; box-sizing: border-box;'

  const tones: ReplyTone[] = ['natural', 'professional', 'friendly', 'confident', 'witty']
  tones.forEach((tone) => {
    const option = document.createElement('option')
    option.value = tone
    option.textContent = `Tone: ${tone}`
    toneSelect.appendChild(option)
  })

  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Generate with AI'
  button.setAttribute(REPLY_AI_BUTTON_ATTR, 'true')
  button.style.cssText =
    'width: 100%; height: 36px; border: 1px solid transparent; background: #1d9bf0; color: #fff; border-radius: 999px; padding: 0 14px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap;'

  const status = document.createElement('div')
  status.setAttribute(REPLY_AI_STATUS_ATTR, 'true')
  status.style.cssText = 'width: 100%; font-size: 11px; color: #71767b; min-height: 14px; overflow-wrap: anywhere;'

  const variants = document.createElement('div')
  variants.setAttribute(REPLY_AI_VARIANTS_ATTR, 'true')
  variants.style.cssText = 'width: 100%; display: none; gap: 8px; flex-direction: column;'

  host.appendChild(title)
  host.appendChild(promptInput)
  host.appendChild(toneSelect)
  host.appendChild(button)
  host.appendChild(status)
  host.appendChild(variants)

  const container = getReplyPanelContainer(composer)
  console.log('[REPLY COMPOSER] Container acquired', { container: container.toString().substring(0, 50) })
  container.appendChild(host)
  console.log('[REPLY COMPOSER] Host appended to container, host is now in DOM')
  console.log('[REPLY COMPOSER] Panel HTML:', host.outerHTML.substring(0, 100))

  const updateStatus = (message: string, isError = false) => {
    status.textContent = message
    status.style.color = isError ? '#f4212e' : '#71767b'
  }

  const renderVariants = (items: string[]) => {
    variants.innerHTML = ''
    if (items.length === 0) {
      variants.style.display = 'none'
      return
    }

    variants.style.display = 'flex'
    items.forEach((value, index) => {
      const card = document.createElement('div')
      card.style.cssText =
        'border: 1px solid #2f3336; border-radius: 10px; padding: 10px; background: #202327; color: #e7e9ea; font-size: 12px; line-height: 1.35;'

      const text = document.createElement('div')
      text.textContent = value
      text.style.cssText = 'margin-bottom: 8px; white-space: pre-wrap; overflow-wrap: anywhere;'

      const useButton = document.createElement('button')
      useButton.type = 'button'
      useButton.textContent = `Use variant ${index + 1}`
      useButton.style.cssText =
        'border: 1px solid transparent; background: #1d9bf0; color: #fff; border-radius: 999px; padding: 6px 11px; font-size: 11px; font-weight: 600; cursor: pointer;'
      useButton.addEventListener('click', () => {
        setComposerText(composer, value)
        updateStatus(`Using variant ${index + 1}.`)
      })

      card.appendChild(text)
      card.appendChild(useButton)
      variants.appendChild(card)
    })
  }

  const onGenerate = async () => {
    console.log('[REPLY COMPOSER] Generate button clicked')
    button.disabled = true
    button.style.opacity = '0.7'
    updateStatus('Generating reply...')

    try {
      const sourceText = getPrimaryTweetText()
      const tone = (toneSelect.value as ReplyTone) ?? 'natural'
      const customPrompt = buildReplyPrompt(promptInput.value, tone)

      console.log('[REPLY COMPOSER] ========== GENERATION DEBUG START ==========')
      console.log('[REPLY COMPOSER] Tweet URL:', window.location.pathname)
      console.log('[REPLY COMPOSER] Source Tweet Text:', sourceText)
      console.log('[REPLY COMPOSER] Tone:', tone)
      console.log('[REPLY COMPOSER] Custom Prompt:', customPrompt)
      console.log('[REPLY COMPOSER] User Prompt:', promptInput.value)
      
      // Log tweet details for debugging
      const statusId = window.location.pathname.match(/\/status\/(\d+)/)?.[1]
      console.log('[REPLY COMPOSER] Status ID:', statusId)
      
      const article = document.querySelector('[data-testid="tweet"]')
      if (article) {
        console.log('[REPLY COMPOSER] Tweet Author:', article.querySelector('[data-testid="tweet"] span')?.textContent?.substring(0, 50))
        console.log('[REPLY COMPOSER] Tweet Element found: Yes')
      } else {
        console.log('[REPLY COMPOSER] Tweet Element found: No')
      }
      
      const composerInput = findComposerEditable(composer)
      console.log('[REPLY COMPOSER] Reply Composer Input exists:', !!composerInput)
      console.log('[REPLY COMPOSER] ========== GENERATION DEBUG END ==========')

      const outputs = await retryWithJitter(
        () => generate({ text: sourceText, customPrompt }),
        { retries: 2, minDelayMs: 100, maxDelayMs: 260 },
      )

      console.log('[REPLY COMPOSER] Generated variants count:', outputs.length)
      outputs.forEach((output, i) => {
        console.log(`[REPLY COMPOSER] Variant ${i + 1}:`, output.substring(0, 80) + (output.length > 80 ? '...' : ''))
      })

      if (outputs.length === 0) {
        throw new Error('No reply generated')
      }

      console.log('[REPLY COMPOSER] Inserting first variant...')
      const inserted = setComposerText(composer, outputs[0] ?? '')
      if (!inserted) {
        console.log('[REPLY COMPOSER] ✗ Failed to insert text into composer')
        throw new Error('Unable to insert generated reply into active editor')
      }
      console.log('[REPLY COMPOSER] ✓ Text inserted successfully')
      
      renderVariants(outputs)
      updateStatus(`Generated ${outputs.length} variants.`)
      void trackEvent('reply_composer_generated', { tone, variantCount: outputs.length })
    } catch (error) {
      console.error('[REPLY COMPOSER] Generation error:', error)
      renderVariants([])
      updateStatus('Reply generation failed. Please try again.', true)
      void trackEvent('reply_composer_generation_failed', {})
    } finally {
      button.disabled = false
      button.style.opacity = '1'
    }
  }

  button.addEventListener('click', () => {
    void onGenerate()
  })

  return () => {
    const parent = host.parentElement
    host.remove()
    if (parent && parent.getAttribute(REPLY_AI_CONTAINER_ATTR) === 'true' && parent.childElementCount === 0) {
      parent.remove()
    }
  }
}

export function observeReplyComposerAi(): () => void {
  if (!isTweetDetailsPage()) {
    console.log('[REPLY COMPOSER OBSERVER] Not a tweet details page, aborting')
    return () => {}
  }

  console.log('[REPLY COMPOSER OBSERVER] Starting observer on status page')

  let activeComposer: Element | null = null
  let cleanup: ReplyComposerCleanup | null = null
  let syncCallCount = 0

  const syncComposer = () => {
    syncCallCount++
    const composers = findReplyComposers()
    console.log(`[REPLY COMPOSER OBSERVER] syncComposer call #${syncCallCount}, found ${composers.length} composers`)
    
    const focusedInput = document.activeElement?.closest(
      '[data-testid="tweetTextarea_0"][contenteditable="true"], textarea[data-testid="tweetTextarea_0"]',
    )
    const focusedComposer = focusedInput ? findComposerRootFromInput(focusedInput) : null
    const nextComposer = focusedComposer ?? composers[0] ?? null

    console.log('[REPLY COMPOSER OBSERVER] Focused composer:', !!focusedComposer, 'Fallback composer:', !!composers[0])
    console.log('[REPLY COMPOSER OBSERVER] Next composer selected:', !!nextComposer)

    if (activeComposer && (!nextComposer || activeComposer !== nextComposer || !document.body.contains(activeComposer))) {
      console.log('[REPLY COMPOSER OBSERVER] Cleaning up previous composer')
      cleanup?.()
      cleanup = null
      activeComposer = null
    }

    if (nextComposer && !cleanup) {
      console.log('[REPLY COMPOSER OBSERVER] Attaching AI to new composer')
      activeComposer = nextComposer
      cleanup = attachReplyComposerAi({ composer: nextComposer })
      console.log('[REPLY COMPOSER OBSERVER] AI attached, cleanup function registered')
    } else if (!nextComposer) {
      console.log('[REPLY COMPOSER OBSERVER] No composer found')
    } else if (cleanup) {
      console.log('[REPLY COMPOSER OBSERVER] Already has cleanup, not reattaching')
    }
  }

  console.log('[REPLY COMPOSER OBSERVER] Setting up mutation observer')
  const observer = new MutationObserver(() => {
    console.log('[REPLY COMPOSER OBSERVER] DOM mutation detected')
    syncComposer()
  })
  observer.observe(document.body, { childList: true, subtree: true })
  
  console.log('[REPLY COMPOSER OBSERVER] Initial sync...')
  syncComposer()

  return () => {
    console.log('[REPLY COMPOSER OBSERVER] Cleanup called')
    observer.disconnect()
    cleanup?.()
    cleanup = null
    activeComposer = null
  }
}
