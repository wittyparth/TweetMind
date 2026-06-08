import { describe, expect, it, vi } from 'vitest'

import { attachReplyComposerAi, observeReplyComposerAi } from './replyComposer'

function createComposer() {
  const composer = document.createElement('div')

  const surface = document.createElement('div')
  surface.setAttribute('data-testid', 'tweetTextarea_0RichTextInputContainer')
  composer.appendChild(surface)

  const textArea = document.createElement('textarea')
  textArea.setAttribute('data-testid', 'tweetmind-composer-input')
  composer.appendChild(textArea)

  document.body.appendChild(composer)
  return { composer, textArea }
}

function createObservedComposer() {
  const composer = document.createElement('div')

  const label = document.createElement('div')
  label.setAttribute('data-testid', 'tweetTextarea_0_label')
  composer.appendChild(label)

  const surface = document.createElement('div')
  surface.setAttribute('data-testid', 'tweetTextarea_0RichTextInputContainer')
  composer.appendChild(surface)

  const editable = document.createElement('div')
  editable.setAttribute('data-testid', 'tweetTextarea_0')
  editable.setAttribute('contenteditable', 'true')
  composer.appendChild(editable)

  const toolbar = document.createElement('div')
  toolbar.setAttribute('data-testid', 'toolBar')
  composer.appendChild(toolbar)

  const postButton = document.createElement('button')
  postButton.setAttribute('data-testid', 'tweetButtonInline')
  composer.appendChild(postButton)

  document.body.appendChild(composer)
  return { composer, editable }
}

function createPrimaryTweet() {
  const tweet = document.createElement('article')
  tweet.setAttribute('data-testid', 'tweet')

  const text = document.createElement('div')
  text.setAttribute('data-testid', 'tweetText')
  text.textContent = 'This is a source tweet from detail page'
  tweet.appendChild(text)

  const anchor = document.createElement('a')
  anchor.href = '/user/status/2037916931542733138'
  anchor.textContent = '7h'
  tweet.appendChild(anchor)

  document.body.appendChild(tweet)
}

describe('reply composer ai', () => {
  it('renders prompt, tone, and generate controls', () => {
    const { composer } = createComposer()
    createPrimaryTweet()

    const cleanup = attachReplyComposerAi({
      composer,
      generate: vi.fn().mockResolvedValue(['Generated reply']),
    })

    expect(composer.querySelector('[data-tweetmind-reply-ai-root]')).not.toBeNull()
    expect(composer.querySelector('[data-tweetmind-reply-ai-prompt]')).not.toBeNull()
    expect(composer.querySelector('[data-tweetmind-reply-ai-tone]')).not.toBeNull()
    expect(composer.querySelector('[data-tweetmind-reply-ai-generate]')).not.toBeNull()

    cleanup()
  })

  it('inserts generated reply into composer', async () => {
    const { composer, textArea } = createComposer()
    createPrimaryTweet()
    const generate = vi.fn().mockResolvedValue(['Inserted AI reply'])

    const cleanup = attachReplyComposerAi({ composer, generate })

    const button = composer.querySelector('[data-tweetmind-reply-ai-generate]') as HTMLButtonElement | null
    expect(button).not.toBeNull()

    button?.click()
    await Promise.resolve()
    await Promise.resolve()

    expect(textArea.value).toBe('Inserted AI reply')

    cleanup()
  })

  it('does not attach outside status pages', () => {
    window.history.pushState({}, '', '/home')
    const { composer } = createComposer()

    const cleanup = observeReplyComposerAi()

    expect(composer.querySelector('[data-tweetmind-reply-ai-root]')).toBeNull()

    cleanup()
  })

  it('attaches only for valid composer structures on status pages', async () => {
    window.history.pushState({}, '', '/user/status/2037916931542733138')

    const stray = document.createElement('div')
    const strayToolbar = document.createElement('div')
    strayToolbar.setAttribute('data-testid', 'toolBar')
    stray.appendChild(strayToolbar)
    document.body.appendChild(stray)

    const { composer } = createObservedComposer()
    const cleanup = observeReplyComposerAi()
    await Promise.resolve()
    await Promise.resolve()

    expect(composer.querySelector('[data-tweetmind-reply-ai-root]')).not.toBeNull()
    expect(stray.querySelector('[data-tweetmind-reply-ai-root]')).toBeNull()

    cleanup()
  })
})
