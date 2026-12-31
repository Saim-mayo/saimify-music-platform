import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { usePlayerStore } from '@/store'
import usePageTitle from './usePageTitle'

describe('usePageTitle', () => {
  const show = (pathname) => renderHook((path) => usePageTitle(path), { initialProps: pathname })

  afterEach(() => act(() => usePlayerStore.setState({ currentTrack: null, isPlaying: false })))

  it.each([
    ['/home', 'Home - Saimify'],
    ['/library', 'Your library - Saimify'],
    ['/playlists/64b1', 'Playlist - Saimify'],
    ['/albums/64b1', 'Album - Saimify'],
    ['/admin/users', 'Admin - Saimify'],
    ['/register', 'Create account - Saimify'],
    ['/welcome', 'Saimify'],
  ])('says which page %s is: %s', (path, title) => {
    show(path)
    expect(document.title).toBe(title)
  })

  it('shows the song while it plays, and the page again after a pause', () => {
    const { rerender } = show('/home')

    act(() => usePlayerStore.setState({ currentTrack: { _id: '1', title: 'Pasoori', artistName: 'Ali Sethi' }, isPlaying: true }))
    expect(document.title).toBe('Pasoori - Ali Sethi')
    rerender('/library')
    expect(document.title).toBe('Pasoori - Ali Sethi')

    act(() => usePlayerStore.setState({ isPlaying: false }))
    expect(document.title).toBe('Your library - Saimify')
  })
})
