import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ViralModal, type ViralVariant } from './ViralModal'

const variants: ViralVariant[] = [
  { text: 'Just shipped this and it changed my week', angle: 'Hook' },
  { text: 'Unpopular opinion: this stack is finally mature', angle: 'Contrarian' },
  { text: 'I made one refactor and velocity doubled', angle: 'Outcome' },
]

describe('ViralModal', () => {
  it('renders variants and lets user select one', () => {
    const onSelect = vi.fn()

    render(
      <ViralModal
        loading={false}
        error={null}
        variants={variants}
        format="short"
        customPrompt=""
        canRestoreOriginal={false}
        onClose={vi.fn()}
        onSelect={onSelect}
        onRegenerate={vi.fn()}
        onFormatChange={vi.fn()}
        onCustomPromptChange={vi.fn()}
        onRestoreOriginal={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /use viral variant 2/i }))

    expect(onSelect).toHaveBeenCalledWith('Unpopular opinion: this stack is finally mature')
  })

  it('shows disabled state for short text requirements outside modal scope', () => {
    render(
      <ViralModal
        loading={true}
        error={null}
        variants={[]}
        format="short"
        customPrompt=""
        canRestoreOriginal={false}
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onRegenerate={vi.fn()}
        onFormatChange={vi.fn()}
        onCustomPromptChange={vi.fn()}
        onRestoreOriginal={vi.fn()}
      />,
    )

    expect(screen.getAllByTestId('tweetmind-skeleton-card')).toHaveLength(3)
  })

  it('supports back to original when enabled', () => {
    const onRestoreOriginal = vi.fn()

    render(
      <ViralModal
        loading={false}
        error={null}
        variants={variants}
        format="short"
        customPrompt=""
        canRestoreOriginal
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onRegenerate={vi.fn()}
        onFormatChange={vi.fn()}
        onCustomPromptChange={vi.fn()}
        onRestoreOriginal={onRestoreOriginal}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /back to original/i }))
    expect(onRestoreOriginal).toHaveBeenCalledTimes(1)
  })
})
