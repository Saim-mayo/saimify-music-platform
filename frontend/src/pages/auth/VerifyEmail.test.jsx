import { StrictMode } from 'react'
import { AxiosError } from 'axios'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import VerifyEmail from './VerifyEmail'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const { adapter } = apiClient.defaults

// StrictMode, like in main.jsx: in development React runs every effect twice.
const openLink = () => render(
  <StrictMode>
    <MemoryRouter initialEntries={['/verify-email?token=abc']}><VerifyEmail /></MemoryRouter>
  </StrictMode>
)

const refuse = (config) => {
  const response = { status: 400, data: { message: 'Invalid or expired verification token' }, headers: {}, config }
  throw new AxiosError('Bad request', 'ERR_BAD_REQUEST', config, null, response)
}

afterEach(() => { apiClient.defaults.adapter = adapter })

describe('confirming an email address', () => {
  it('sends the link once, because it works only once', async () => {
    const used = []
    apiClient.defaults.adapter = async (config) => {
      used.push(config.url)
      if (used.length > 1) refuse(config)
      return { data: { message: 'Email verified successfully' }, status: 200, headers: {}, config }
    }

    openLink()

    expect(await screen.findByText('Email verified successfully')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to login' })).toHaveAttribute('href', '/login')
    expect(used).toEqual(['/auth/verify-email?token=abc'])
  })

  it('says what a link that was used before means', async () => {
    apiClient.defaults.adapter = async (config) => refuse(config)

    openLink()

    expect(await screen.findByText(/already used or is too old.*you can log in/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend verification email' })).toBeInTheDocument()
  })
})
