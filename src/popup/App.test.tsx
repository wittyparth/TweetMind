import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { App } from './App'

describe('Popup App', () => {
  it('switches between profile and settings tabs', async () => {
    render(<App />)

    expect(screen.getByText(/what are you currently building/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /settings/i }))

    expect(await screen.findByText(/provider/i)).toBeInTheDocument()
    expect(screen.getByText(/auth session/i)).toBeInTheDocument()
  })
})
