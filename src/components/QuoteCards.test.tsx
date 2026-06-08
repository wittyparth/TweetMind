import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { QuoteCards, type QuoteVariant } from './QuoteCards'

const variants: QuoteVariant[] = [
  { text: 'This is the missing angle', angle: 'Insightful' },
  { text: 'Hot take but true', angle: 'Contrarian' },
  { text: 'Relatable in every sprint', angle: 'Relatable' },
]

describe('QuoteCards', () => {
  it('renders three quote variant cards', () => {
    render(
      <QuoteCards
        loading={false}
        variants={variants}
        customPrompt=""
        error={null}
        onSelect={vi.fn()}
        onRegenerate={vi.fn()}
        onCustomPromptChange={vi.fn()}
      />,
    )

    expect(screen.getByText('This is the missing angle')).toBeInTheDocument()
    expect(screen.getByText('Hot take but true')).toBeInTheDocument()
    expect(screen.getByText('Relatable in every sprint')).toBeInTheDocument()
  })

  it('fires onSelect when a variant is clicked', () => {
    const onSelect = vi.fn()
    render(
      <QuoteCards
        loading={false}
        variants={variants}
        customPrompt=""
        error={null}
        onSelect={onSelect}
        onRegenerate={vi.fn()}
        onCustomPromptChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /use variant 2/i }))

    expect(onSelect).toHaveBeenCalledWith('Hot take but true')
  })

  it('supports regenerate and custom prompt', () => {
    const onRegenerate = vi.fn()
    const onCustomPromptChange = vi.fn()

    render(
      <QuoteCards
        loading={false}
        variants={variants}
        customPrompt=""
        error={null}
        onSelect={vi.fn()}
        onRegenerate={onRegenerate}
        onCustomPromptChange={onCustomPromptChange}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(/make it punchier/i), {
      target: { value: 'make it skeptical' },
    })
    fireEvent.click(screen.getByRole('button', { name: /regenerate/i }))

    expect(onCustomPromptChange).toHaveBeenCalledWith('make it skeptical')
    expect(onRegenerate).toHaveBeenCalledTimes(1)
  })
})
