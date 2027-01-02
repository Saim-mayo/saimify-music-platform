import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { addSongToPlaylist, apiClient, likeSong, removeSongFromPlaylist } from '@/api'
import { useAuthStore, usePlayerStore } from '@/store'
import PlaylistView from './PlaylistView'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = (n) => ({ _id: `song-${n}`, title: `Song ${n}`, artistName: 'Singer', source: 'youtube', youtubeId: `video-${n}`, coverUrl: `/cover-${n}.jpg` })
const songs = [song(1), song(2), song(3)]

describe('PlaylistView', () => {
  const { adapter } = apiClient.defaults
  const { togglePlay } = usePlayerStore.getState()
  const player = () => usePlayerStore.getState()
  let me
  let users = 0
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push(detail.message)

  const button = (name) => screen.getByRole('button', { name })
  const press = (name) => act(async () => { fireEvent.click(button(name)) })
  const titles = () => within(screen.getByRole('list', { name: 'Songs' })).getAllByRole('listitem').map((row) => row.querySelector('strong').textContent)
  const sent = (method, url) => requests.filter((request) => request.method === method && request.url === url).map((request) => request.data)

  const open = async (id = 'list-1') => {
    render(
      <MemoryRouter initialEntries={[`/playlists/${id}`]}>
        <Routes>
          <Route path="/playlists/:playlistId" element={<PlaylistView />} />
          <Route path="/library" element={<p>The library</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await act(async () => {})
  }

  // answers: the data, or an error with its status and message.
  beforeEach(() => {
    // Every test has its own user, so the likes of the one before are forgotten.
    users += 1
    me = { _id: `user-${users}`, username: 'saba' }
    requests = []
    messages = []
    answers = {
      'get /playlists/list-1': { playlist: { _id: 'list-1', title: 'Road trip', user: me, songs } },
      'get /likes/user': { songs: [] },
      // The server sends the owner only as an id here.
      'put /playlists/list-1': { playlist: { _id: 'list-1', title: 'Hunza', user: me._id, songs: [] } },
    }
    apiClient.defaults.adapter = async (config) => {
      const data = config.data instanceof FormData ? Object.fromEntries(config.data) : config.data && JSON.parse(config.data)
      requests.push({ method: config.method, url: config.url, data })
      const answer = answers[`${config.method} ${config.url}`] || {}
      if (answer.status) throw new AxiosError('failed', 'ERR', config, null, { status: answer.status, data: answer })
      return { data: answer, status: 200, headers: {}, config }
    }
    useAuthStore.setState({ user: me })
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    act(() => {
      player().resetPlayback()
      usePlayerStore.setState({ togglePlay, shuffleEnabled: false })
      useAuthStore.setState({ user: null })
    })
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  it('shows the name, how many songs there are, and every song', async () => {
    await open()

    expect(screen.getByRole('heading', { level: 1, name: 'Road trip' })).toBeInTheDocument()
    expect(screen.getByText('3 songs')).toBeInTheDocument()
    expect(titles()).toEqual(['Song 1', 'Song 2', 'Song 3'])
    // No cover of its own: it takes the one of its first song.
    expect(screen.getByRole('img', { name: 'Road trip' })).toHaveAttribute('src', '/cover-1.jpg')
  })

  describe('the keys', () => {
    it('play all songs in their order, also when shuffle was on', async () => {
      usePlayerStore.setState({ shuffleEnabled: true })
      await open()

      await press('Play playlist')

      expect(player().currentTrack.title).toBe('Song 1')
      expect(player().queue.map(({ title }) => title)).toEqual(['Song 1', 'Song 2', 'Song 3'])
      expect(player().shuffleEnabled).toBe(false)
    })

    it('shuffle: the mode is on, and a random song of the list comes first', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      await open()

      await press('Shuffle playlist')

      expect(player().shuffleEnabled).toBe(true)
      expect(player().currentTrack.title).toBe('Song 3')
      expect(player().currentIndex).toBe(2)
      expect(player().queue).toHaveLength(3)
    })

    it('shuffle never starts the song that plays already', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99)
      await open()
      await press('Shuffle playlist')

      await press('Shuffle playlist')

      expect(player().shuffleEnabled).toBe(true)
      expect(player().currentTrack.title).toBe('Song 2')
    })

    it('stop a playlist that plays, and it goes on where it was', async () => {
      const toggle = vi.fn()
      await open()
      await press('Play playlist')
      act(() => usePlayerStore.setState({ isPlaying: true, togglePlay: toggle }))

      await press('Pause playlist')

      expect(toggle).toHaveBeenCalledTimes(1)
    })

    it('start this playlist when the song on the stage came from another list', async () => {
      await open()
      act(() => {
        player().playTrack(songs[1], songs, 1, { type: 'playlist', id: 'list-2', label: 'Other' })
        usePlayerStore.setState({ isPlaying: true })
      })

      await press('Play playlist')

      expect(player().currentTrack.title).toBe('Song 1')
    })

    it('have no shuffle for one song', async () => {
      answers['get /playlists/list-1'].playlist.songs = [song(1)]
      await open()

      expect(screen.getByText('1 song')).toBeInTheDocument()
      expect(button('Play playlist')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Shuffle playlist' })).toBeNull()
    })
  })

  describe('the menu of a song', () => {
    const takeOut = async (title) => {
      await press(`More for ${title}`)
      await press('Remove from this playlist')
    }

    it('takes it out of the playlist', async () => {
      await open()

      await takeOut('Song 2')

      await waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 3']))
      expect(sent('post', '/playlists/remove-song')).toEqual([{ playlistId: 'list-1', songId: 'song-2' }])
      expect(screen.getByText('2 songs')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('brings it back to its place when the server refuses', async () => {
      answers['post /playlists/remove-song'] = { status: 500 }
      await open()

      await takeOut('Song 2')

      await waitFor(() => expect(messages).toEqual(['The song was not removed. Check your connection.']))
      expect(titles()).toEqual(['Song 1', 'Song 2', 'Song 3'])
    })

    it('is content when another window was faster', async () => {
      answers['post /playlists/remove-song'] = { status: 409, message: 'Song not in playlist' }
      await open()

      await takeOut('Song 2')

      await waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 3']))
      expect(messages).toEqual([])
    })
  })

  describe('a change from somewhere else', () => {
    const LIST = 'get /playlists/list-1'
    const loads = () => sent('get', '/playlists/list-1').length
    const serverHas = (...numbers) => { answers[LIST] = { playlist: { ...answers[LIST].playlist, songs: numbers.map(song) } } }

    it('in the menu of its own row: the row waits until the menu has closed', async () => {
      answers['get /playlists/user'] = { playlists: [{ _id: 'list-1', title: 'Road trip', songs }] }
      answers['post /playlists/remove-song'] = { playlist: { _id: 'list-1', title: 'Road trip', songs: [song(1), song(3)] } }
      await open()
      await press('More for Song 2')
      await press('Add to playlist')

      serverHas(1, 3)
      await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Road trip/ })) })
      expect(sent('post', '/playlists/remove-song')).toHaveLength(1)
      expect(screen.getByRole('dialog', { name: 'Add to playlist' })).toBeInTheDocument()
      expect(titles()).toContain('Song 2')
      expect(loads()).toBe(1)

      await press('Close')
      await waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 3']))
      expect(screen.getByText('2 songs')).toBeInTheDocument()
      expect(loads()).toBe(2)
    })

    it('in the player: the new song is seen at once', async () => {
      await open()
      serverHas(1, 2, 3, 4)

      await act(async () => { await addSongToPlaylist({ playlistId: 'list-1', songId: 'song-4' }) })

      expect(titles()).toEqual(['Song 1', 'Song 2', 'Song 3', 'Song 4'])
      expect(screen.getByRole('heading', { level: 1, name: 'Road trip' })).toBeInTheDocument()
    })

    it('in another playlist: this one is not asked for', async () => {
      await open()

      await act(async () => { await addSongToPlaylist({ playlistId: 'list-2', songId: 'song-4' }) })
      await act(async () => { await likeSong({ songId: 'song-1' }) })

      expect(loads()).toBe(1)
    })

    it('of this page itself: it is not asked for either', async () => {
      await open()

      await press('More for Song 2')
      await press('Remove from this playlist')

      await waitFor(() => expect(sent('post', '/playlists/remove-song')).toHaveLength(1))
      await act(async () => {})
      expect(loads()).toBe(1)
    })

    it('that cannot be loaded: the old list stays', async () => {
      await open()
      answers[LIST] = { status: 500 }

      await act(async () => { await removeSongFromPlaylist({ playlistId: 'list-1', songId: 'song-2' }) })

      expect(loads()).toBe(2)
      expect(titles()).toHaveLength(3)
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('the menu of the playlist', () => {
    const openStep = async (name) => {
      await press('More for this playlist')
      if (name) await press(name)
    }
    const field = () => screen.getByRole('textbox', { name: 'Name of the playlist' })
    const rename = async (name) => {
      fireEvent.change(field(), { target: { value: name } })
      await press('Save')
    }

    it('changes the name, and the owner can change it once more', async () => {
      await open()
      await openStep('Rename')
      expect(field()).toHaveValue('Road trip')

      await rename('  Hunza ')

      expect(sent('put', '/playlists/list-1')).toEqual([{ title: 'Hunza' }])
      expect(screen.getByRole('heading', { level: 1, name: 'Hunza' })).toBeInTheDocument()
      expect(titles()).toHaveLength(3)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

      await openStep('Rename')
      expect(field()).toHaveValue('Hunza')
    })

    it('says so in the sheet when there is a playlist with this name already', async () => {
      answers['put /playlists/list-1'] = { status: 409, message: 'Duplicate entry found' }
      await open()
      await openStep('Rename')

      await rename('Wedding')

      expect(screen.getByRole('alert')).toHaveTextContent('You already have a playlist with this name.')
      expect(field()).toHaveValue('Wedding')
      expect(screen.getByRole('heading', { level: 1, name: 'Road trip' })).toBeInTheDocument()
    })

    it('does not save a name that is too short', async () => {
      await open()
      await openStep('Rename')

      fireEvent.change(field(), { target: { value: ' a ' } })

      expect(button('Save')).toBeDisabled()
    })

    it('asks before it deletes', async () => {
      await open()

      await openStep('Delete playlist')
      expect(screen.getByRole('dialog', { name: 'Delete “Road trip”?' })).toBeInTheDocument()
      expect(button('Cancel')).toHaveFocus()
      await press('Cancel')
      expect(sent('delete', '/playlists/list-1')).toHaveLength(0)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

      await openStep('Delete playlist')
      await press('Delete')
      expect(sent('delete', '/playlists/list-1')).toHaveLength(1)
      expect(screen.getByText('The library')).toBeInTheDocument()
      expect(messages).toEqual(['Playlist deleted.'])
    })

    it('stays when the playlist was not deleted, and says why', async () => {
      answers['delete /playlists/list-1'] = { status: 500, message: 'The server is busy.' }
      await open()
      await openStep('Delete playlist')

      await press('Delete')

      expect(screen.getByRole('alert')).toHaveTextContent('The server is busy.')
      expect(titles()).toHaveLength(3)
    })

    describe('a new cover', () => {
      const file = new File(['x'], 'cover.png', { type: 'image/png' })
      const cover = () => screen.getByRole('img', { name: 'Road trip' }).getAttribute('src')
      const choose = () => act(async () => { fireEvent.change(screen.getByLabelText('New cover'), { target: { files: [file] } }) })

      // jsdom does not have this one.
      beforeEach(() => { URL.createObjectURL = () => 'blob:new' })
      afterEach(() => { delete URL.createObjectURL })

      it('is sent and seen', async () => {
        await open()
        expect(screen.getByLabelText('New cover')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp') // what the server takes

        await choose()

        expect(sent('put', '/playlists/list-1')[0].cover.name).toBe('cover.png')
        expect(cover()).toBe('blob:new')
        expect(messages).toEqual(['Cover changed.'])
      })

      it('goes away again when the server refuses it', async () => {
        answers['put /playlists/list-1'] = { status: 403, message: 'This is not possible in the demo.' }
        await open()

        await choose()

        expect(cover()).toBe('/cover-1.jpg')
        expect(messages).toEqual(['This is not possible in the demo.'])
      })
    })
  })

  it('belongs to its owner: a friend can play it, but not change it', async () => {
    answers['get /playlists/list-1'].playlist.user = { _id: 'somebody', username: 'sana' }
    await open()

    expect(screen.getByText('by sana, 3 songs')).toBeInTheDocument()
    expect(button('Play playlist')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More for this playlist' })).toBeNull()

    await press('More for Song 1')
    expect(button('Add to queue')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove from this playlist' })).toBeNull()
  })

  describe('the liked songs', () => {
    beforeEach(() => { answers['get /likes/user'] = { songs } })

    it('have the newest on top and no menu of a playlist', async () => {
      await open('liked')

      expect(screen.getByRole('heading', { level: 1, name: 'Liked songs' })).toBeInTheDocument()
      expect(titles()).toEqual(['Song 3', 'Song 2', 'Song 1'])
      expect(screen.queryByRole('button', { name: 'More for this playlist' })).toBeNull()
      // The same heart as in the library, and not the picture of the first song.
      expect(document.querySelector('.collection-head .liked-cover .icon-heart')).toBeInTheDocument()
      expect(document.querySelector('.collection-head img')).toBeNull()

      await press('More for Song 1')
      expect(screen.queryByRole('button', { name: 'Remove from this playlist' })).toBeNull()
    })

    it('get a new one on top when its heart is given in the player', async () => {
      await open('liked')
      await act(async () => { fireEvent.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: /library/i })) })
      answers['get /likes/user'] = { songs: [song(1), song(2), song(9)] }

      await act(async () => { await likeSong({ songId: 'song-9' }) })

      // Song 3 has lost its heart. It stays, so a mistake can be taken back.
      expect(titles()).toEqual(['Song 9', 'Song 3', 'Song 2', 'Song 1'])
      expect(screen.getByText('3 songs')).toBeInTheDocument()
    })

    it('keep a song whose heart was taken away, but do not count it', async () => {
      await open('liked')

      await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Remove from library' })[0]) })

      expect(sent('post', '/likes/unlike')).toEqual([{ songId: 'song-3' }])
      expect(screen.getByText('2 songs')).toBeInTheDocument()
      expect(titles()).toHaveLength(3)
      expect(button('Add to library')).toBeInTheDocument()
    })

    it('say how to get the first one', async () => {
      answers['get /likes/user'] = { songs: [] }
      await open('liked')

      expect(screen.getByText('Tap the heart of a song, and it waits for you here.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Find songs' })).toHaveAttribute('href', '/search')
    })
  })

  describe('an empty playlist', () => {
    beforeEach(() => { answers['get /playlists/list-1'].playlist.songs = [] })

    it('has nothing to play, and shows the way to songs', async () => {
      await open()

      expect(screen.getByText('This playlist has no songs yet.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Find songs' })).toHaveAttribute('href', '/search')
      expect(screen.queryByRole('link', { name: 'Open Artist Studio' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Play playlist' })).toBeNull()
      expect(button('More for this playlist')).toBeInTheDocument()
    })

    it('shows an artist the way to the own songs too', async () => {
      useAuthStore.setState({ user: { ...me, role: 'artist', artistVerification: { status: 'approved' } } })
      await open()

      expect(screen.getByRole('link', { name: 'Open Artist Studio' })).toHaveAttribute('href', '/artist')
    })
  })

  it('shows a long list in parts, and plays all of it', async () => {
    // Not by role here: with so many rows that takes seconds.
    const rows = () => document.querySelectorAll('.song-row')
    answers['get /playlists/list-1'].playlist.songs = Array.from({ length: 60 }, (_, i) => song(i + 1))
    await open()
    expect(rows()).toHaveLength(50)

    fireEvent.click(screen.getByText('Show more'))
    expect(rows()).toHaveLength(60)
    expect(screen.queryByText('Show more')).toBeNull()

    await act(async () => { fireEvent.click(screen.getByLabelText('Play playlist')) })
    expect(player().queue).toHaveLength(60)
  })

  it('can be loaded again after an error', async () => {
    const { 'get /playlists/list-1': good } = answers
    answers['get /playlists/list-1'] = { status: 500 }
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('This playlist did not load.')

    answers['get /playlists/list-1'] = good
    await press('Retry')

    expect(titles()).toHaveLength(3)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not blame the connection when the login has ended', async () => {
    answers['get /playlists/list-1'] = { status: 401 }
    await open()
    expect(screen.getByRole('alert')).toHaveTextContent('Your login has ended. Please log in again.')
  })

  it.each([[404, 'deleted'], [403, 'private'], [400, 'a wrong address']])('says that there is none, without a Retry (%i, %s)', async (status) => {
    answers['get /playlists/list-1'] = { status }
    await open()

    expect(screen.getByRole('heading', { level: 1, name: 'Playlist not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to your library' })).toHaveAttribute('href', '/library')
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })
})
