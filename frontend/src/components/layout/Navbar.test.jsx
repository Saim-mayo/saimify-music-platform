import { act, fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import Navbar from './Navbar'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const OWNER = 'by Muhammad Saim Akhtar'

describe('Navbar', () => {
  const { adapter } = apiClient.defaults
  const Address = () => <output>{useLocation().pathname}</output>
  const back = () => screen.queryByRole('button', { name: 'Go back' })
  let unread

  // Like a link from outside: the history of the browser starts at this page.
  const open = async (path) => {
    window.history.replaceState(null, '', path)
    render(<BrowserRouter><Navbar /><Link to="/playlists/1">Road trip</Link><Address /></BrowserRouter>)
    await act(async () => {})
  }

  beforeEach(() => {
    unread = 0
    apiClient.defaults.adapter = async (config) => ({ data: config.url === '/notifications/unread-count' ? { count: unread } : {}, status: 200, headers: {}, config })
    useAuthStore.setState({ user: { _id: 'sam', username: 'sam' }, isAuthenticated: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    act(() => {
      useAuthStore.setState({ user: null, isAuthenticated: false })
      useNotificationStore.setState({ unreadCount: 0 })
    })
    apiClient.defaults.adapter = adapter
    window.history.replaceState(null, '', '/')
  })

  it('has the name of the app and of its owner on Home, and nothing to go back to', async () => {
    await open('/home')

    expect(screen.getByRole('link', { name: 'Saimify home' })).toHaveTextContent(OWNER)
    expect(back()).toBeNull()
  })

  it.each([
    ['/search', 'Search', false],
    ['/library', 'Your library', false],
    ['/player', 'Player', true],
    ['/profile', 'Profile', false],
    ['/billing', 'Billing', false],
    ['/notifications', 'Notifications', true],
    ['/artist', 'Artist Studio', true],
  ])('names the page %s', async (path, title, hasBack) => {
    await open(path)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.queryByText(OWNER)).toBeNull()
    expect(Boolean(back())).toBe(hasBack)
  })

  it('leaves the heading to an album or a playlist, and only has the way back', async () => {
    await open('/albums/1')

    expect(screen.queryByRole('heading')).toBeNull()
    expect(back()).toBeInTheDocument()
  })

  it('goes back to the page before', async () => {
    await open('/library')
    fireEvent.click(screen.getByRole('link', { name: 'Road trip' }))
    expect(screen.getByRole('status')).toHaveTextContent('/playlists/1')

    fireEvent.click(back())

    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('/library'))
  })

  it('goes to Home from a page that was opened by its own link', async () => {
    await open('/playlists/1')

    fireEvent.click(back())

    expect(screen.getByRole('status')).toHaveTextContent('/home')
  })

  it('counts the unread notifications, and asks again after a while', async () => {
    vi.useFakeTimers()
    unread = 3
    await open('/home')
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByRole('link', { name: 'Notifications, 3 new' })).toHaveTextContent('3')

    unread = 120
    await act(() => vi.advanceTimersByTimeAsync(30000))
    expect(screen.getByRole('link', { name: 'Notifications, 120 new' })).toHaveTextContent('99+')
  })

  it('shows no number when everything is read', async () => {
    await open('/home')

    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveTextContent('')
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications')
  })

  it('offers a visitor without an account the two ways in', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
    await open('/home')

    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Join' })).toHaveAttribute('href', '/register')
    expect(screen.getByText(OWNER)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Notifications' })).toBeNull()
  })
})
