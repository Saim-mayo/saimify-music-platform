import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import useHomeData from '@/features/home/useHomeData'
import { useAuthStore } from '@/store'
import ProtectedRoute from './ProtectedRoute'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

describe('ProtectedRoute', () => {
  const { adapter } = apiClient.defaults
  let status

  beforeEach(() => {
    vi.useFakeTimers()
    apiClient.defaults.adapter = async (config) => {
      const response = { data: { user: { username: 'sam' } }, status, headers: {}, config }
      if (status >= 400) throw new AxiosError('failed', 'ERR', config, null, response)
      return response
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    apiClient.defaults.adapter = adapter
    act(() => useAuthStore.setState({ user: null, isAuthenticated: false, serverError: false, initialized: false }))
  })

  const openHome = async () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<ProtectedRoute>Home page</ProtectedRoute>} />
          <Route path="/welcome" element="Welcome page" />
        </Routes>
      </MemoryRouter>,
    )
    await act(async () => {
      const done = useAuthStore.getState().fetchMe()
      await vi.advanceTimersByTimeAsync(10000)
      await done
    })
  }

  it.each([500, 503, 429])('keeps the user on the page when the server answers %i', async (code) => {
    status = code
    await openHome()
    expect(screen.queryByText('Welcome page')).toBeNull()

    status = 200
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByText('Home page')).toBeInTheDocument()
  })

  it('sends a user without a session to the welcome page', async () => {
    status = 401
    await openHome()
    expect(screen.getByText('Welcome page')).toBeInTheDocument()
  })

  // Somebody logs in in another tab. This one gets the new user when it renews the login, and its page belongs to the old one.
  it('opens the page again when the user is another one, and only then', async () => {
    const asked = vi.fn()
    apiClient.defaults.adapter = async (config) => {
      const { username } = useAuthStore.getState().user
      if (config.params?.source === 'youtube') asked(username)
      return { data: { songs: [{ _id: username, title: `Song for ${username}` }] }, status: 200, headers: {}, config }
    }
    const Page = () => useHomeData().shown.songs.map(({ title }) => title).join()
    const login = (user) => act(async () => {
      useAuthStore.setState({ user, isAuthenticated: true, initialized: true })
      await vi.advanceTimersByTimeAsync(1000)
    })
    await login({ _id: '1', username: 'sam' })
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<ProtectedRoute><Page /></ProtectedRoute>} />
          <Route path="/welcome" element="Welcome page" />
        </Routes>
      </MemoryRouter>,
    )
    await act(() => vi.advanceTimersByTimeAsync(1000))
    await login({ _id: '1', username: 'sam', avatar: 'new.jpg' })
    expect(screen.getByText('Song for sam')).toBeInTheDocument()
    expect(asked.mock.calls).toEqual([['sam']])

    await login({ _id: '2', username: 'zoe' })

    expect(screen.getByText('Song for zoe')).toBeInTheDocument()
  })
})
