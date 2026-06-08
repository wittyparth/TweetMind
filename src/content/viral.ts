import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ViralModal, type ViralFormat, type ViralVariant } from '../components/ViralModal'
import { generateVariants } from '../lib/llm'
import { retryWithJitter } from '../lib/retry'
import { trackEvent } from '../lib/telemetry'

export function shouldEnableViralButton(text: string): boolean {
  return text.trim().length >= 20
}

type AttachViralOptions = {
  composer: Element
  generate?: (input: { text: string; format: ViralFormat; customPrompt?: string }) => Promise<string[]>
}

type ViralCleanup = () => void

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
      current.matches('[data-testid="tweetmind-viral-composer"]') ||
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

function findViralComposers(): Element[] {
  const roots = new Set<Element>()
  document.querySelectorAll('[data-testid="tweetmind-viral-composer"]').forEach((item) => roots.add(item))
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
  return fallback instanceof HTMLTextAreaElement ? fallback : null
}

export function attachViralFeature(options: AttachViralOptions): ViralCleanup {
  const { composer } = options
  const generate =
    options.generate ??
    ((input: { text: string; format: ViralFormat; customPrompt?: string }) =>
      generateVariants({ mode: 'viral', text: `${input.text} [${input.format}]`, customPrompt: input.customPrompt }))

  const existing = composer.querySelector('[data-tweetmind-make-viral]')
  if (existing) {
    return () => {
      composer.querySelector('[data-tweetmind-viral-root]')?.remove()
    }
  }

  const input = findComposerInput(composer)
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = '✦ Make it Viral'
  button.setAttribute('data-tweetmind-make-viral', 'true')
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
  button.disabled = !shouldEnableViralButton(input?.value ?? '')

  const host = document.createElement('div')
  host.setAttribute('data-tweetmind-viral-host', 'true')
  host.style.cssText = 'width: 100%; margin-top: 10px;'

  const actionTarget = getComposerActionTarget(composer)
  actionTarget.appendChild(button)

  const panelAnchor = getComposerPanelAnchor(composer)
  if (panelAnchor === composer) {
    composer.appendChild(host)
  } else {
    panelAnchor.insertAdjacentElement('afterend', host)
  }

  const root: Root = createRoot(host)
  let mounted = true
  let loading = false
  let error: string | null = null
  let format: ViralFormat = 'short'
  let customPrompt = ''
  let variants: ViralVariant[] = []
  let originalText = input?.value ?? ''
  let replaced = false

  const onInputChange = () => {
    const current = findComposerInput(composer)?.value ?? ''
    button.disabled = !shouldEnableViralButton(current)
  }

  input?.addEventListener('input', onInputChange)

  function render() {
    if (!mounted) {
      return
    }

    root.render(
      createElement(ViralModal, {
        loading,
        error,
        variants,
        format,
        customPrompt,
        canRestoreOriginal: replaced,
        onClose: () => {
          root.unmount()
          host.remove()
        },
        onSelect: (value: string) => {
          const target = findComposerInput(composer)
          if (!target) {
            return
          }
          if (!replaced) {
            originalText = target.value
          }
          replaced = true
          target.value = value
          target.dispatchEvent(new Event('input', { bubbles: true }))
          render()
        },
        onRegenerate: () => {
          void runGeneration()
        },
        onFormatChange: (value: ViralFormat) => {
          format = value
          render()
        },
        onCustomPromptChange: (value: string) => {
          customPrompt = value
          render()
        },
        onRestoreOriginal: () => {
          const target = findComposerInput(composer)
          if (!target) {
            return
          }
          target.value = originalText
          target.dispatchEvent(new Event('input', { bubbles: true }))
          replaced = false
          render()
        },
      }),
    )
  }

  async function runGeneration() {
    loading = true
    error = null
    render()

    try {
      const text = findComposerInput(composer)?.value ?? ''
      const outputs = await retryWithJitter(
        () => generate({ text, format, customPrompt }),
        { retries: 2, minDelayMs: 120, maxDelayMs: 300 },
      )
      variants = outputs.map((item, index) => ({
        text: item,
        angle: ['Hook', 'Relatable', 'Outcome'][index] ?? 'Variant',
      }))
      void trackEvent('viral_generated', { variantCount: outputs.length, format })
    } catch {
      variants = []
      error = 'Viral generation failed. Try again.'
      void trackEvent('viral_generation_failed', { format })
    } finally {
      loading = false
      render()
    }
  }

  button.addEventListener('click', () => {
    if (button.disabled) {
      return
    }
    void runGeneration()
  })

  return () => {
    mounted = false
    input?.removeEventListener('input', onInputChange)
    root.unmount()
    host.remove()
    button.remove()
  }
}

export function observeViralComposer(): () => void {
  const activeCleanups = new Map<Element, ViralCleanup>()

  function syncComposers() {
    const composers = findViralComposers()
    const liveSet = new Set(composers)

    for (const [composer, cleanup] of activeCleanups.entries()) {
      if (!liveSet.has(composer) || !document.body.contains(composer)) {
        cleanup()
        activeCleanups.delete(composer)
      }
    }

    for (const composer of composers) {
      if (!activeCleanups.has(composer)) {
        activeCleanups.set(composer, attachViralFeature({ composer }))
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
