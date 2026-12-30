import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/store'
import Welcome from './Welcome'

const { startDemo } = useAuthStore.getState()

const openWelcome = () => render(
  <MemoryRouter initialEntries={['/welcome']}>
    <Routes>
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/" element={<p>Home page</p>} />
    </Routes>
  </MemoryRouter>
)

afterEach(() => useAuthStore.setState({ startDemo }))

describe('Welcome screen', () => {
  it('shows the polished product headline and key journey actions', () => {
    openWelcome()

    expect(screen.getByText(/start listening/i)).toBeInTheDocument()
    expect(screen.getByText(/curated for every mood/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
  })

  it('opens the demo with one click', async () => {
    const start = vi.fn().mockResolvedValue({ username: 'demo_1' })
    useAuthStore.setState({ startDemo: start })
    openWelcome()

    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }))

    expect(screen.getByRole('button', { name: /opening the demo/i })).toBeDisabled()
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(start).toHaveBeenCalledOnce()
  })

  it('says why the demo did not open and lets the visitor try again', async () => {
    const error = { response: { status: 429, data: { message: 'You started the demo too often.' } } }
    useAuthStore.setState({ startDemo: vi.fn().mockRejectedValue(error) })
    openWelcome()

    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('You started the demo too often.')
    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeEnabled()
  })
})
