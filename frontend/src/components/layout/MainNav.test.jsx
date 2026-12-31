import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import Search from '@/pages/user/Search'
import { useAuthStore, useNotificationStore } from '@/store'
import MainNav from './MainNav'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const listener = { _id: 'sam', username: 'sam', role: 'user' }
const artist = { ...listener, role: 'artist', artistVerification: { status: 'approved' } }
const admin = { ...listener, role: 'admin' }

describe('MainNav', () => {
  const { adapter } = apiClient.defaults
  const Address = () => <output>{useLocation().pathname}</output>
  const nav = () => screen.getByRole('navigation', { name: 'Main' })
  const links = () => [...nav().querySelectorAll('a:not(.main-nav-logo)')]
  const tap = (name) => act(async () => { fireEvent.click(links().find((link) => link.textContent === name)) })

  const open = (path, { user = listener, page = null } = {}) => {
    useAuthStore.setState({ user, isAuthenticated: Boolean(user) })
    return render(<MemoryRouter initialEntries={[path]}>{page}<MainNav /><Address /></MemoryRouter>)
  }

  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    act(() => {
      useAuthStore.setState({ user: null, isAuthenticated: false })
      useNotificationStore.setState({ unreadCount: 0 })
    })
    apiClient.defaults.adapter = adapter
  })

  it.each([
    ['/home', ['Home']],
    ['/search', ['Search']],
    ['/library', ['Library']],
    ['/playlists/1', ['Library']],
    ['/billing', ['Billing']],
    ['/profile', ['Profile']],
    ['/artist', ['Artist Studio']],
    ['/notifications', []],
    ['/albums/1', []],
  ])('lights up the place of %s: %j', (path, places) => {
    open(path, { user: artist })
    const texts = links().map((link) => link.lastElementChild.textContent)
    const lit = links().flatMap((link, place) => (link.classList.contains('is-active') ? place : []))

    expect(lit.map((place) => texts[place])).toEqual(places)
    // The spot of light stands there, or goes out on a page that has no place here.
    expect(nav().classList.contains('is-dark')).toBe(!places.length)
    if (places.length) expect(nav().style.getPropertyValue('--tab')).toBe(String(lit[0]))
  })

  it.each([
    ['a listener', listener, []],
    ['an artist', artist, ['/artist']],
    ['an artist who still waits', { ...artist, artistVerification: { status: 'pending' } }, []],
    ['an admin', admin, ['/admin']],
    ['a visitor of the demo', { ...artist, isDemo: true }, ['/artist', '/admin']],
  ])('has five places, and on a laptop also what only %s has', (who, user, more) => {
    open('/home', { user })

    const [forAll, forLaptop] = [false, true].map((isWide) => links().filter((link) => link.classList.contains('wide-only') === isWide))
    expect(forAll.map((link) => link.getAttribute('href'))).toEqual(['/home', '/search', '/library', '/billing', '/profile'])
    expect(forLaptop.map((link) => link.getAttribute('href'))).toEqual(more)
  })

  it('has the picture of the user as the sign of the profile', () => {
    open('/home', { user: { ...listener, avatar: 'https://example.com/sam.png' } })

    expect(screen.getByRole('link', { name: 'Profile' }).querySelector('img')).toHaveAttribute('src', 'https://example.com/sam.png')
  })

  it.each([
    [0, 'Profile', null],
    [3, 'Profile, 3 new notifications', '3'],
    [120, 'Profile, 120 new notifications', '99+'],
  ])('says at the profile when there are %i new notifications', (unreadCount, name, count) => {
    open('/home')
    act(() => useNotificationStore.setState({ unreadCount }))

    const profile = screen.getByRole('link', { name })
    expect(profile).toHaveAttribute('href', '/profile')
    expect(profile.querySelector('.count')?.textContent ?? null).toBe(count)
  })

  describe('a tap on the page that is open already', () => {
    it('goes back to its top', async () => {
      open('/library')

      await tap('Library')

      expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
      expect(screen.getByRole('status')).toHaveTextContent('/library')
    })

    it('puts the cursor into the search', async () => {
      open('/search', { page: <Search /> })
      expect(screen.getByRole('searchbox')).not.toHaveFocus()

      await tap('Search')

      expect(window.scrollTo).toHaveBeenCalled()
      expect(screen.getByRole('searchbox')).toHaveFocus()
    })

    it('is something else than a tap inside a playlist: that opens the library', async () => {
      open('/playlists/1')

      await tap('Library')

      expect(screen.getByRole('status')).toHaveTextContent('/library')
      expect(window.scrollTo).not.toHaveBeenCalled()
    })
  })
})
