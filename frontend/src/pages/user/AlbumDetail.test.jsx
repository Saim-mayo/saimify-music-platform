import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { useAuthStore, usePlayerStore } from '@/store'
import { tonesOfGenre } from '@/utils/coverLight'
import { showLight } from '@/utils/roomLight'
import AlbumDetail from './AlbumDetail'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const artist = { _id: 'artist-1', username: 'Komiku' }
const song = (n, more) => ({ _id: `song-${n}`, title: `Song ${n}`, artist, coverUrl: `/cover-${n}.jpg`, ...more })

describe('AlbumDetail', () => {
  const { adapter } = apiClient.defaults
  const player = () => usePlayerStore.getState()
  let answers
  let album

  const button = (name) => screen.getByRole('button', { name })
  const press = (name) => act(async () => { fireEvent.click(button(name)) })
  const rows = () => within(screen.getByRole('list', { name: 'Songs' })).getAllByRole('listitem')

  const open = async () => {
    render(<MemoryRouter initialEntries={['/albums/album-1']}><Routes><Route path="/albums/:albumId" element={<AlbumDetail />} /></Routes></MemoryRouter>)
    await act(async () => {})
  }

  // answers: the data, or an error with its status.
  beforeEach(() => {
    album = { _id: 'album-1', title: 'Helice', artist, genre: 'Lofi', musics: [song(1), song(2)] }
    answers = { '/music/albums/album-1': { album }, '/likes/user': { songs: [] } }
    apiClient.defaults.adapter = async (config) => {
      const answer = answers[config.url] || {}
      if (answer.status) throw new AxiosError('failed', 'ERR', config, null, { status: answer.status, data: answer })
      return { data: answer, status: 200, headers: {}, config }
    }
    useAuthStore.setState({ user: { _id: 'user-1' } })
  })

  afterEach(() => {
    act(() => {
      player().resetPlayback()
      usePlayerStore.setState({ shuffleEnabled: false })
      useAuthStore.setState({ user: null })
    })
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  it('shows the name, the artist and how many songs there are, and has no menu', async () => {
    await open()

    expect(screen.getByRole('heading', { level: 1, name: 'Helice' })).toBeInTheDocument()
    expect(screen.getByText('by Komiku, 2 songs')).toBeInTheDocument()
    expect(button('Shuffle album')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /for this album/ })).toBeNull()
  })

  it('shows the length only when every song has one', async () => {
    album.musics = [song(1, { duration: 200 }), song(2)]
    await open()
    expect(screen.getByText('by Komiku, 2 songs')).toBeInTheDocument()
  })

  it('adds the lengths of its songs', async () => {
    album.musics = [song(1, { duration: 200 }), song(2, { duration: 100 })]
    await open()
    expect(screen.getByText('by Komiku, 2 songs, 5:00')).toBeInTheDocument()
  })

  it('gives its songs a number, because the cover is on top already', async () => {
    await open()

    expect(rows().map((row) => row.querySelector('.song-number').textContent)).toEqual(['1', '2'])
    expect(rows()[0].querySelector('img')).toBeNull()
  })

  it('shows the covers when a song comes from YouTube', async () => {
    album.musics = [song(1), song(2, { source: 'youtube', youtubeId: 'video-2' })]
    await open()

    expect(rows().map((row) => row.querySelector('img').getAttribute('src'))).toEqual(['/cover-1.jpg', '/cover-2.jpg'])
    expect(rows()[0].querySelector('.song-number')).toBeNull()
  })

  it('plays from the first song, or from the one that was tapped', async () => {
    await open()

    await press('Play album')
    expect(player().currentTrack.title).toBe('Song 1')
    expect(player().queue).toHaveLength(2)

    await press('Play Song 2 by Komiku')
    expect(player().currentIndex).toBe(1)
    expect(player().playbackContext).toEqual({ type: 'album', id: 'album-1', label: 'Helice' })
  })

  describe('the light of the room', () => {
    const light = () => document.documentElement.style.getPropertyValue('--song-h')
    const lightOf = (genre) => String(tonesOfGenre(genre)[0][0])

    beforeEach(() => {
      showLight(tonesOfGenre()) // the lamp of an empty room
      // jsdom does not load pictures. Without a cover the light is the one of the kind of music.
      album.musics = [song(1, { coverUrl: '' })]
    })

    it('comes from the album, also when a song only waits in the small bar', async () => {
      usePlayerStore.setState({ currentTrack: { _id: 'song-9', title: 'Waiting' }, isStageOpen: false })
      await open()

      expect(light()).toBe(lightOf('Lofi'))
    })

    it('belongs to the song as long as one is on the stage', async () => {
      usePlayerStore.setState({ currentTrack: { _id: 'song-9', title: 'On the stage' }, isStageOpen: true })
      await open()
      expect(light()).toBe(lightOf())

      await act(async () => usePlayerStore.setState({ isStageOpen: false }))
      expect(light()).toBe(lightOf('Lofi'))
    })
  })

  it('says that there are no songs yet', async () => {
    album.musics = []
    await open()

    expect(screen.getByText('This album has no songs yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('can be loaded again after an error', async () => {
    answers['/music/albums/album-1'] = { status: 500 }
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('This album did not load.')

    answers['/music/albums/album-1'] = { album }
    await press('Retry')

    expect(rows()).toHaveLength(2)
  })

  it('does not blame the connection when the login has ended', async () => {
    answers['/music/albums/album-1'] = { status: 401 }
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('Your login has ended. Please log in again.')
  })

  it('says that there is none, without a Retry', async () => {
    answers['/music/albums/album-1'] = { status: 404 }
    await open()

    expect(screen.getByRole('heading', { level: 1, name: 'Album not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/home')
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })
})
