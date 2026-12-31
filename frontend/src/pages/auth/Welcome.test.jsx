import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/store'
import Welcome from './Welcome'

const { startDemo, fetchMe } = useAuthStore.getState()

const openWelcome = () => render(
  <MemoryRouter initialEntries={['/welcome']}>
    <Routes>
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/" element={<p>Home page</p>} />
    </Routes>
  </MemoryRouter>
)

afterEach(() => {
  useAuthStore.setState({ startDemo, fetchMe, user: null, serverError: false })
  window.localStorage.clear()
})

describe('Welcome screen', () => {
  it('says what the app is and shows the three ways in', () => {
    openWelcome()

    expect(screen.getByRole('heading', { name: 'Start listening' })).toBeInTheDocument()
    expect(screen.getByText(/pakistani, punjabi, bollywood and sufi songs/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Muhammad Saim Akhtar' })).toHaveAttribute('href')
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

  // Somebody comes back on another day: a new account would be empty again.
  it.each([
    ['goes on with the demo of this browser', { _id: 'demo1', isDemo: true }, 0],
    ['starts a new one when that demo is over', null, 1],
    ['starts a new one when somebody else is logged in meanwhile', { _id: 'sam' }, 1],
  ])('%s', async (what, found, starts) => {
    const start = vi.fn().mockResolvedValue({ username: 'demo_2' })
    window.localStorage.setItem('saimify-demo', JSON.stringify({ id: 'demo1' }))
    useAuthStore.setState({ startDemo: start, fetchMe: vi.fn().mockResolvedValue(found) })
    openWelcome()

    fireEvent.click(screen.getByRole('button', { name: 'Continue the demo' }))

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(start).toHaveBeenCalledTimes(starts)
  })

  // A new demo would take the place of the old one, with all the playlists in it.
  it('starts no new demo while the server does not answer', async () => {
    const start = vi.fn()
    const noAnswer = async () => { useAuthStore.setState({ serverError: true }); return null }
    window.localStorage.setItem('saimify-demo', JSON.stringify({ id: 'demo1' }))
    useAuthStore.setState({ startDemo: start, fetchMe: noAnswer })
    openWelcome()

    fireEvent.click(screen.getByRole('button', { name: 'Continue the demo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('We cannot reach the server right now.')
    expect(screen.getByRole('button', { name: 'Continue the demo' })).toBeEnabled()
    expect(start).not.toHaveBeenCalled()
  })
})
