import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ReplyModal, type ReplyVariant } from './ReplyModal'

const variants: ReplyVariant[] = [
  { text: 'This is straight facts', angle: 'Insightful' },
  { text: 'Bruh this era is insane', angle: 'Relatable' },
  { text: 'Skill issue but fixable', angle: 'Contrarian' },
]

function renderModal(overrides: Partial<ComponentProps<typeof ReplyModal>> = {}) {
  const props: ComponentProps<typeof ReplyModal> = {
    loading: false,
    error: null,
    variants,
    mode: 'reply',
    customPrompt: '',
    isPinned: false,
    onPinToggle: vi.fn(),
    onClose: vi.fn(),
    onRegenerate: vi.fn(),
    onModeChange: vi.fn(),
    onCustomPromptChange: vi.fn(),
    onCopy: vi.fn(),
    onReply: vi.fn(),
    ...overrides,
  }

  const utils = render(<ReplyModal {...props} />)
  return { ...utils, props }
}

describe('ReplyModal', () => {
  it('shows skeleton cards while loading', () => {
    renderModal({ loading: true, variants: [] })
    expect(screen.getAllByTestId('tweetmind-skeleton-card')).toHaveLength(3)
  })

  it('renders variants with character counts', () => {
    renderModal()
    expect(screen.getAllByText(/chars$/i)).toHaveLength(3)
    expect(screen.getByText('This is straight facts')).toBeInTheDocument()
  })

  it('closes on ESC when unpinned', () => {
    const onClose = vi.fn()
    renderModal({ onClose, isPinned: false })

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not close on ESC when pinned', () => {
    const onClose = vi.fn()
    renderModal({ onClose, isPinned: true })

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on outside click when unpinned', () => {
    const onClose = vi.fn()
    renderModal({ onClose, isPinned: false })

    fireEvent.mouseDown(document.body)

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('fires action callbacks', () => {
    const onRegenerate = vi.fn()
    const onPinToggle = vi.fn()
    renderModal({ onRegenerate, onPinToggle })

    fireEvent.click(screen.getByRole('button', { name: /pin/i }))
    fireEvent.click(screen.getByRole('button', { name: /regenerate/i }))

    expect(onPinToggle).toHaveBeenCalledTimes(1)
    expect(onRegenerate).toHaveBeenCalledTimes(1)
  })
})
