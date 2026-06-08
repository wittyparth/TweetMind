import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SettingsTab } from './SettingsTab'

describe('SettingsTab', () => {
  it('shows theme toggle and usage stats section', async () => {
    render(<SettingsTab />)

    expect(await screen.findByText(/theme preference/i)).toBeInTheDocument()
    expect(screen.getByText(/usage today/i)).toBeInTheDocument()
  })

  it('allows switching provider and saving settings', async () => {
    render(<SettingsTab />)

    const provider = await screen.findByLabelText(/provider/i)
    fireEvent.change(provider, { target: { value: 'openai' } })

    fireEvent.click(screen.getByRole('button', { name: /save settings/i }))

    expect(await screen.findByText(/settings saved/i)).toBeInTheDocument()
  })
})
