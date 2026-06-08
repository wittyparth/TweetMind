import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { QuoteCards, type QuoteVariant } from '../components/QuoteCards'
import { generateVariants } from '../lib/llm'
import { retryWithJitter } from '../lib/retry'
import { trackEvent } from '../lib/telemetry'

type AttachQuoteFeatureOptions = {
  composer: Element
  initialContextText?: string
  prefillComposerText?: string
  autoGenerate?: boolean
  generate?: (input: { text: string; customPrompt?: string }) => Promise<string[]>
}

type QuoteFeatureCleanup = () => void

const QUOTE_BUTTON_ATTR = 'data-tweetmind-generate-quote'
const PENDING_QUOTE_CONTEXT_KEY = 'tweetmind.pendingQuoteContext'
const PENDING_QUOTE_MAX_AGE_MS = 120_000

type PendingQuoteContext = {
  tweetText: string
  permalink?: string
  createdAt: number
}

const COMPOSER_INPUT_SELECTOR = [
  'textarea[data-testid="tweetmind-composer-input"]',
  'textarea[data-testid="tweetTextarea_0"]',
  'div[data-testid="tweetTextarea_0"][contenteditable="true"]',
  'textarea',
].join(', ')

function getComposerActionBar(composer: Element): Element | null {
  return composer.querySelector('[data-testid="toolBar"]') ?? composer.querySelector('[role="group"]')
}

function getComposerActionTarget(composer: Element): Element {
  const actionBar = getComposerActionBar(composer)
  if (!actionBar) {
    return composer
  }

  return actionBar.querySelector('nav[role="navigation"]') ?? actionBar
}

function getComposerPanelAnchor(composer: Element): Element {
  return (
    composer.querySelector('[data-testid="tweetTextarea_0RichTextInputContainer"]') ??
    composer.querySelector('[data-testid="tweetTextarea_0_label"]') ??
    composer
  )
}

function findComposerRootFromInput(input: Element): Element | null {
  let current: Element | null = input
  while (current && current !== document.body) {
    if (
      current.matches('[data-testid="tweetmind-quote-composer"]') ||
      current.matches('form') ||
      current.matches('[role="dialog"]')
    ) {
      return current
    }

    const hasToolbar = Boolean(current.querySelector('[data-testid="toolBar"]'))
    const hasComposerSurface = Boolean(
      current.querySelector('[data-testid="tweetTextarea_0RichTextInputContainer"], [data-testid="tweetTextarea_0_label"]'),
    )
    if (hasToolbar && hasComposerSurface) {
      return current
    }

    current = current.parentElement
  }

  return input.parentElement
}

function resolveComposerRoot(input: Element): Element | null {
  return findComposerRootFromInput(input)
}

function findQuoteComposers(): Element[] {
  const roots = new Set<Element>()
  document.querySelectorAll('[data-testid="tweetmind-quote-composer"]').forEach((item) => roots.add(item))
  document.querySelectorAll(COMPOSER_INPUT_SELECTOR).forEach((node) => {
    const root = resolveComposerRoot(node)
    if (root) {
      roots.add(root)
    }
  })
  return [...roots]
}

function findComposerInput(composer: Element): HTMLTextAreaElement | null {
  const direct = composer.querySelector('[data-testid="tweetmind-composer-input"]')
  if (direct instanceof HTMLTextAreaElement) {
    return direct
  }

  const fallback = composer.querySelector('textarea')
  if (fallback instanceof HTMLTextAreaElement) {
    return fallback
  }

  return null
}

function findComposerEditable(composer: Element): HTMLElement | null {
  const rich = composer.querySelector('div[data-testid="tweetTextarea_0"][contenteditable="true"]')
  if (rich instanceof HTMLElement) {
    return rich
  }

  const fallback = composer.querySelector('[contenteditable="true"]')
  return fallback instanceof HTMLElement ? fallback : null
}

function getComposerText(composer: Element): string {
  const textarea = findComposerInput(composer)
  if (textarea) {
    return textarea.value
  }

  return findComposerEditable(composer)?.textContent?.trim() ?? ''
}

function setComposerText(composer: Element, value: string) {
  const textarea = findComposerInput(composer)
  if (textarea) {
    textarea.value = value
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }

  const editable = findComposerEditable(composer)
  if (editable) {
    editable.textContent = value
    editable.dispatchEvent(new Event('input', { bubbles: true }))
  }
}

export function setPendingQuoteContext(tweetText: string, permalink?: string) {
  const payload: PendingQuoteContext = {
    tweetText,
    permalink,
    createdAt: Date.now(),
  }
  localStorage.setItem(PENDING_QUOTE_CONTEXT_KEY, JSON.stringify(payload))
}

export function consumePendingQuoteContext(): PendingQuoteContext | null {
  const raw = localStorage.getItem(PENDING_QUOTE_CONTEXT_KEY)
  if (!raw) {
    return null
  }

  localStorage.removeItem(PENDING_QUOTE_CONTEXT_KEY)
  try {
    const parsed = JSON.parse(raw) as PendingQuoteContext
    if (!parsed?.tweetText || Date.now() - parsed.createdAt > PENDING_QUOTE_MAX_AGE_MS) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function attachQuoteFeature(options: AttachQuoteFeatureOptions): QuoteFeatureCleanup {
  const { composer } = options
  const generate =
    options.generate ??
    ((input: { text: string; customPrompt?: string }) =>
      generateVariants({ mode: 'quote', text: input.text, customPrompt: input.customPrompt }))

  const existing = composer.querySelector(`[${QUOTE_BUTTON_ATTR}]`)
  if (existing) {
    return () => {
      composer.querySelector('[data-tweetmind-quote-root]')?.remove()
    }
  }

  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = '✦ Generate Quote'
  button.setAttribute(QUOTE_BUTTON_ATTR, 'true')
  button.className = 'tweetmind-generate-quote'

  const host = document.createElement('div')
  host.setAttribute('data-tweetmind-quote-host', 'true')
  host.style.cssText = 'width: 100%;'

  const actionTarget = getComposerActionTarget(composer)
  actionTarget.appendChild(button)

  const panelAnchor = getComposerPanelAnchor(composer)
  if (panelAnchor === composer) {
    composer.appendChild(host)
  } else {
    panelAnchor.insertAdjacentElement('afterend', host)
  }

  button.style.cssText = [
    'margin-left: 8px',
    'padding: 6px 10px',
    'border-radius: 999px',
    'border: 1px solid rgba(71, 85, 105, 0.7)',
    'background: #15202b',
    'color: #f8fafc',
    'font-size: 12px',
    'line-height: 1',
    'cursor: pointer',
    'display: inline-flex',
    'align-items: center',
    'height: 32px',
    'white-space: nowrap',
  ].join(';')

  const root: Root = createRoot(host)
  let mounted = true
  let isPanelOpen = Boolean(options.autoGenerate)
  let loading = false
  let customPrompt = ''
  let variants: QuoteVariant[] = []
  let error: string | null = null

  if (options.prefillComposerText && !getComposerText(composer).trim()) {
    setComposerText(composer, options.prefillComposerText)
  }

  function render() {
    if (!mounted) {
      return
    }

    if (!isPanelOpen) {
      host.style.marginTop = '0'
      root.render(null)
      return
    }

    host.style.marginTop = '10px'

    root.render(
      createElement(QuoteCards, {
        loading,
        variants,
        customPrompt,
        error,
        onSelect: (value: string) => {
          setComposerText(composer, value)
        },
        onRegenerate: () => {
          void runGeneration()
        },
        onCustomPromptChange: (value: string) => {
          customPrompt = value
          render()
        },
      }),
    )
  }

  async function runGeneration(contextOverride?: string) {
    loading = true
    error = null
    render()

    try {
      const contextText = contextOverride ?? getComposerText(composer)
      const outputs = await retryWithJitter(
        () => generate({ text: contextText, customPrompt }),
        { retries: 2, minDelayMs: 100, maxDelayMs: 260 },
      )
      variants = outputs.map((item, index) => ({
        text: item,
        angle: ['Insightful', 'Contrarian', 'Relatable'][index] ?? 'Variant',
      }))
      void trackEvent('quote_generated', { variantCount: outputs.length })
    } catch {
      variants = []
      error = 'Quote generation failed. Try again.'
      void trackEvent('quote_generation_failed', {})
    } finally {
      loading = false
      render()
    }
  }

  button.addEventListener('click', () => {
    isPanelOpen = true
    void runGeneration()
  })

  render()

  if (options.autoGenerate) {
    void runGeneration(options.initialContextText)
  }

  return () => {
    mounted = false
    root.unmount()
    host.remove()
    button.remove()
  }
}

export function observeQuoteComposer(): () => void {
  const activeCleanups = new Map<Element, QuoteFeatureCleanup>()
  let pendingContext: PendingQuoteContext | null = null

  function syncComposers() {
    if (!pendingContext) {
      pendingContext = consumePendingQuoteContext()
    }

    const composers = findQuoteComposers()
    const liveSet = new Set(composers)

    for (const [composer, cleanup] of activeCleanups.entries()) {
      if (!liveSet.has(composer) || !document.body.contains(composer)) {
        cleanup()
        activeCleanups.delete(composer)
      }
    }

    for (const composer of composers) {
      if (!activeCleanups.has(composer)) {
        const usePending = pendingContext
        activeCleanups.set(
          composer,
          attachQuoteFeature({
            composer,
            initialContextText: usePending?.tweetText,
            prefillComposerText: usePending?.permalink,
            autoGenerate: Boolean(usePending),
          }),
        )
        pendingContext = null
      }
    }
  }

  const observer = new MutationObserver(() => syncComposers())

  observer.observe(document.body, { childList: true, subtree: true })
  syncComposers()

  return () => {
    observer.disconnect()
    for (const cleanup of activeCleanups.values()) {
      cleanup()
    }
    activeCleanups.clear()
  }
}
