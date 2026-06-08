export const AI_BUTTON_ATTR = 'data-tweetmind-ai-button'
export const QUOTE_BUTTON_ATTR = 'data-tweetmind-quote-button'

function getInjectionAnchor(tweetElement: Element): { anchor: Element; mode: 'after' | 'append' } | null {
  const replyAction = tweetElement.querySelector('[data-testid="reply"]')
  if (replyAction) {
    const parent = replyAction.parentElement ?? replyAction
    return { anchor: parent, mode: 'after' }
  }

  const actionBar = tweetElement.querySelector('[role="group"]')
  if (actionBar) {
    return { anchor: actionBar, mode: 'append' }
  }

  return null
}

export function injectAiButton(tweetElement: Element, onClick: () => void) {
  if (tweetElement.querySelector(`[${AI_BUTTON_ATTR}]`)) {
    return
  }

  const target = getInjectionAnchor(tweetElement)
  if (!target) {
    return
  }

  const button = createActionButton('✦ AI', AI_BUTTON_ATTR, onClick)

  if (target.mode === 'after') {
    target.anchor.insertAdjacentElement('afterend', button)
    return
  }

  target.anchor.appendChild(button)
}

export function injectQuoteButton(tweetElement: Element, onClick: () => void) {
  if (tweetElement.querySelector(`[${QUOTE_BUTTON_ATTR}]`)) {
    return
  }

  const target = getInjectionAnchor(tweetElement)
  if (!target) {
    return
  }

  const button = createActionButton('✦ Quote', QUOTE_BUTTON_ATTR, onClick)
  if (target.mode === 'after') {
    const aiButton = tweetElement.querySelector(`[${AI_BUTTON_ATTR}]`)
    if (aiButton) {
      aiButton.insertAdjacentElement('afterend', button)
    } else {
      target.anchor.insertAdjacentElement('afterend', button)
    }
    return
  }

  target.anchor.appendChild(button)
}

export function removeAiButton(tweetElement: Element) {
  tweetElement.querySelector(`[${AI_BUTTON_ATTR}]`)?.remove()
}

export function removeQuoteButton(tweetElement: Element) {
  tweetElement.querySelector(`[${QUOTE_BUTTON_ATTR}]`)?.remove()
}

function createActionButton(label: string, attr: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.className = 'tweetmind-ai-button'
  button.setAttribute(attr, 'true')

  const baseStyle = [
    'margin-left: 8px',
    'padding: 4px 10px',
    'border-radius: 999px',
    'border: 1px solid rgba(29, 155, 240, 0.35)',
    'background: rgba(29, 155, 240, 0.1)',
    'color: #1d9bf0',
    'font-size: 12px',
    'font-weight: 600',
    'line-height: 1',
    'cursor: pointer',
    'display: inline-flex',
    'align-items: center',
    'gap: 4px',
    'white-space: nowrap',
    'transition: background 120ms ease, border-color 120ms ease, transform 80ms ease',
    'vertical-align: middle',
  ].join(';')

  button.style.cssText = baseStyle

  button.addEventListener('mouseenter', () => {
    button.style.background = 'rgba(29, 155, 240, 0.2)'
    button.style.borderColor = 'rgba(29, 155, 240, 0.6)'
    button.style.transform = 'translateY(-1px)'
  })

  button.addEventListener('mouseleave', () => {
    button.style.background = 'rgba(29, 155, 240, 0.1)'
    button.style.borderColor = 'rgba(29, 155, 240, 0.35)'
    button.style.transform = 'none'
  })

  button.addEventListener('mousedown', () => {
    button.style.transform = 'scale(0.95)'
  })

  button.addEventListener('mouseup', () => {
    button.style.transform = 'none'
  })

  button.addEventListener('click', onClick)

  return button
}
