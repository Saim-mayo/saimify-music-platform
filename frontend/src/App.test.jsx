import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { useAuthStore, usePlayerStore } from '@/store'
import App from './App'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {}, subscribeToWake: () => () => {}, isServerWaking: () => false }))

const HOUR_MS = 60 * 60 * 1000
const sam = { _id: 'sam', username: 'sam', role: 'user' }

describe('App', () => {
  const { adapter } = apiClient.defaults

  const open = async (path, user = sam) => {
    window.history.replaceState(null, '', path)
    apiClient.defaults.adapter = async (config) => ({ data: config.url === '/users/me' ? { user } : {}, status: 200, headers: {}, config })
    render(<App />)
    await screen.findByRole('main', {}, { timeout: 5000 })
    await act(async () => {})
  }

  beforeEach(() => vi.spyOn(window, 'scrollTo').mockImplementation(() => {}))

  afterEach(() => {
    vi.restoreAllMocks()
    act(() => {
      useAuthStore.setState({ user: null, isAuthenticated: false, initialized: false })
      usePlayerStore.setState({ currentTrack: null, isStageOpen: false })
    })
    apiClient.defaults.adapter = adapter
    window.history.replaceState(null, '', '/')
  })

  // The Tab key and a screen reader go through the document in this order.
  it('has the navigation before the page and the player after it', async () => {
    await open('/library')

    const parts = [
      screen.getByRole('button', { name: 'Skip to the page' }),
      screen.getByRole('link', { name: 'Notifications' }),
      screen.getByRole('navigation', { name: 'Main' }),
      screen.getByRole('main'),
      screen.getByRole('region', { name: 'Player' }),
    ]
    const inOrder = [...parts].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    expect(inOrder).toEqual(parts)
  })

  it('shows a way out when the player breaks, and not an empty page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await open('/library')

    act(() => usePlayerStore.setState({ currentTrack: { _id: 'broken', title: { not: 'a text' } }, isStageOpen: true }))

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load again' })).toBeInTheDocument()
  })

  it('names the page in the tab of the browser', async () => {
    await open('/library')
    expect(document.title).toBe('Your library - Saimify')
  })

  describe('reminds a visitor of the demo on the next day', () => {
    const since = Date.now() - 26 * HOUR_MS
    const visitor = { ...sam, isDemo: true, createdAt: new Date(since).toISOString(), demoEndsAt: new Date(since + 7 * 24 * HOUR_MS).toISOString() }
    const reminder = { name: /^Your demo ends in \d days$/ }
    const seeAt = (path) => waitFor(() => {
      expect(window.location.pathname).toBe(path)
      expect(screen.getByRole('dialog', reminder)).toBeInTheDocument()
    }, { timeout: 5000 })

    // Two of these addresses only lead to another page, and a change of the page closes every sheet.
    it.each([
      ['/library', '/library'],
      ['/', '/home'],
      ['/playlists', '/library'],
    ])('who opens the app at %s', async (path, page) => {
      await open(path, visitor)

      await seeAt(page)
    })

    it('who goes on with it from the first page', async () => {
      window.localStorage.setItem('saimify-demo', JSON.stringify({ id: sam._id }))
      await open('/welcome', visitor)
      fireEvent.click(await screen.findByRole('button', { name: 'Continue the demo' }, { timeout: 5000 }))

      await seeAt('/home')
    })
  })
})
