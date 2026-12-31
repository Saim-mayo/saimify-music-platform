import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { normalizeTrack } from '@/domain/media'
import { useAuthStore, usePlayerStore } from '@/store'
import { CollectionHead, LikeButton, SongCard, SongMenu, SongRow } from '.'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const own = { _id: 'own-1', title: 'Own song', artist: { username: 'Band' } }
const video = { _id: 'video-1', title: 'Pasoori | Coke Studio', artistName: 'Ali Sethi', source: 'youtube', youtubeId: 'abc' }
const songs = [own, video]

describe('a song on a page', () => {
  const { adapter } = apiClient.defaults
  const { togglePlay } = usePlayerStore.getState()
  const player = () => usePlayerStore.getState()
  const button = (name) => screen.getByRole('button', { name })
  const press = (name) => act(async () => { fireEvent.click(button(name)) })
  const show = (children) => render(<MemoryRouter>{children}</MemoryRouter>)
  let answers
  let requests
  let messages
  let users = 0
  const onToast = ({ detail }) => messages.push(detail.message)

  beforeEach(() => {
    requests = []
    messages = []
    answers = { '/likes/user': { songs: [] }, '/playlists/user': { playlists: [{ _id: 'list-1', title: 'Road trip', songs: [] }] }, '/playlists/add-song': { playlist: { _id: 'list-1', title: 'Road trip', songs: [own] } }, '/queue/add': { queue: [own, video] } }
    apiClient.defaults.adapter = async (config) => {
      requests.push([config.url, config.data && JSON.parse(config.data)])
      const data = answers[config.url] || {}
      if (data.status) throw new AxiosError('failed', 'ERR', config, null, { status: data.status, data })
      return { data, status: 200, headers: {}, config }
    }
    // Every test has its own user, so the likes of the one before are forgotten.
    users += 1
    useAuthStore.setState({ user: { _id: `user-${users}` } })
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    act(() => {
      player().resetPlayback()
      usePlayerStore.setState({ togglePlay })
      useAuthStore.setState({ user: null })
    })
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
  })

  describe.each([['SongRow', SongRow], ['SongCard', SongCard]])('%s', (name, Song) => {
    const showSongs = () => show(songs.map((song) => <Song key={song._id} song={song} songs={songs} />))

    it('plays at one tap, and the next songs of its list come after it', async () => {
      showSongs()

      await press('Play Own song by Band')

      expect(player().isStageOpen).toBe(true)
      expect(player().currentTrack.title).toBe('Own song')
      expect(player().queue.map((song) => song.title)).toEqual(['Own song', 'Pasoori | Coke Studio'])

      await press('Play Pasoori | Coke Studio by Ali Sethi')
      expect(player().currentIndex).toBe(1)
    })

    it('says Pause while its song plays, and a tap stops it and goes on, not from the start', async () => {
      const toggle = vi.fn()
      usePlayerStore.setState({ currentTrack: normalizeTrack(own), queue: songs, isPlaying: true, isStageOpen: true, progress: 95, togglePlay: toggle })
      showSongs()

      await press('Pause Own song by Band')
      expect(toggle).toHaveBeenCalledTimes(1)

      act(() => usePlayerStore.setState({ isPlaying: false }))
      await press('Play Own song by Band')
      expect(toggle).toHaveBeenCalledTimes(2)
      expect(player().progress).toBe(95)
      expect(button('Play Pasoori | Coke Studio by Ali Sethi')).toBeInTheDocument()
    })

    it('starts a song that only waits in the small bar together with its list', async () => {
      usePlayerStore.setState({ currentTrack: normalizeTrack(own), queue: [], isStageOpen: false })
      showSongs()

      await press('Play Own song by Band')

      expect(player().isStageOpen).toBe(true)
      expect(player().queue).toHaveLength(2)
    })

    it('carries the sign of YouTube only when it comes from there', () => {
      showSongs()

      expect(within(button('Play Pasoori | Coke Studio by Ali Sethi')).getByRole('img', { name: 'YouTube' })).toBeInTheDocument()
      expect(within(button('Play Own song by Band')).queryByRole('img', { name: 'YouTube' })).toBeNull()
    })
  })

  // The big key of a playlist only pauses when the music came from this playlist.
  it('that was started from Home does not belong to the playlist that played before', async () => {
    const third = { ...own, _id: 'own-3', title: 'Third song' }
    const home = [third, own]
    show(<><CollectionHead from={{ type: 'playlist', id: 'gym', label: 'Gym' }} songs={songs} />{home.map((song) => <SongCard key={song._id} song={song} songs={home} />)}</>)
    await press('Play playlist')
    expect(player().queue).toHaveLength(2)

    await press('Play Third song by Band')
    await press('Play Own song by Band')
    expect(player().queue.map((song) => song.title)).toEqual(['Third song', 'Own song'])

    await press('Play playlist')
    expect(player().queue.map((song) => song.title)).toEqual(['Own song', 'Pasoori | Coke Studio'])
  })

  it('shows its number in place of the cover, and a note in place of the artist', () => {
    show(<SongRow song={{ ...own, coverUrl: '/cover.jpg' }} number={7} note="3:20" />)

    const hit = button('Play Own song by Band')
    expect(hit).toHaveTextContent('7')
    expect(hit).toHaveTextContent('3:20')
    expect(hit).not.toHaveTextContent('Band')
    expect(hit.querySelector('img')).toBeNull()
  })

  describe('the heart', () => {
    it('knows the songs that are liked already', async () => {
      answers['/likes/user'] = { songs: [video] }
      show(songs.map((song) => <SongRow key={song._id} song={song} songs={songs} />))

      expect(await screen.findByRole('button', { name: 'Remove from library' })).toHaveClass('is-on')
      expect(screen.getAllByRole('button', { name: 'Add to library' })).toHaveLength(1)
    })

    it('fills at one tap and empties at the next one', async () => {
      show(<LikeButton song={own} />)
      await vi.waitFor(() => expect(requests).toHaveLength(1))

      await press('Add to library')
      expect(button('Remove from library')).toHaveClass('is-on')

      await press('Remove from library')
      expect(button('Add to library')).not.toHaveClass('is-on')
      expect(requests).toEqual([['/likes/user', undefined], ['/likes/like', { songId: 'own-1' }], ['/likes/unlike', { songId: 'own-1' }]])
    })
  })

  describe('the menu behind the three dots', () => {
    const menu = () => screen.queryByRole('dialog')
    const open = async (song = own, children) => {
      show(<SongMenu song={song}>{children}</SongMenu>)
      await press(`More for ${song.title}`)
    }

    it('says which song it belongs to', async () => {
      await open(video)

      expect(menu()).toHaveAccessibleName('Pasoori | Coke Studio')
      expect(menu()).toHaveTextContent('Ali Sethi')
    })

    it('puts the song into the library and closes', async () => {
      await open()

      await press('Add to library')

      expect(requests).toContainEqual(['/likes/like', { songId: 'own-1' }])
      expect(menu()).toBeNull()
    })

    // A card has no heart of its own, and a page can have cards only.
    it('knows a liked song also when there is no heart on the page', async () => {
      answers['/likes/user'] = { songs: [own] }
      show(<SongCard song={own} songs={songs} />)

      await press('More for Own song')

      expect(await screen.findByRole('button', { name: 'Remove from library' })).toBeInTheDocument()
    })

    it('puts the song into the queue, says so and closes', async () => {
      await open()

      await press('Add to queue')

      await vi.waitFor(() => expect(messages).toEqual(['Added to queue.']))
      expect(requests).toContainEqual(['/queue/add', { songId: 'own-1' }])
      expect(player().queue).toHaveLength(2)
      expect(menu()).toBeNull()
    })

    it('does not add the song that is in the player', async () => {
      usePlayerStore.setState({ currentTrack: normalizeTrack(own), queue: songs, isStageOpen: true })
      await open()

      await press('Add to queue')

      expect(messages).toEqual(['This song is in the player already.'])
      expect(requests.map(([url]) => url)).not.toContain('/queue/add')
    })

    it('says why the song did not get into the queue', async () => {
      answers['/queue/add'] = { status: 404, message: 'Song not found' }
      await open()

      await press('Add to queue')

      await vi.waitFor(() => expect(messages).toEqual(['Song not found']))
    })

    it('has the playlists in a second step, and a way back to the first one', async () => {
      await open()

      await press('Add to playlist')
      expect(menu()).toHaveAccessibleName('Add to playlist')
      await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Road trip/ })) })
      expect(requests).toContainEqual(['/playlists/add-song', { playlistId: 'list-1', songId: 'own-1' }])

      await press('Back to the menu')
      expect(menu()).toHaveAccessibleName('Own song')
      expect(button('Add to queue')).toBeInTheDocument()
    })

    it('has room for more lines of the place where the song is', async () => {
      const remove = vi.fn()
      await open(own, (leave) => <button type="button" onClick={() => { remove(); leave() }}>Remove from this playlist</button>)

      await press('Remove from this playlist')

      expect(remove).toHaveBeenCalledOnce()
      expect(menu()).toBeNull()
    })

    it('takes such lines from a row, too', async () => {
      show(<SongRow song={own} songs={songs}><p>One more line</p></SongRow>)

      await press('More for Own song')

      expect(menu()).toHaveTextContent('One more line')
    })
  })
})
