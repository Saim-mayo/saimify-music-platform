import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { apiClient } from '@/api'
import { useAuthStore, useLikesStore, useLocalSongsStore, usePlayerStore } from '@/store'
import Library from './Library'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = (n, more) => ({ _id: `song-${n}`, title: `Song ${n}`, coverUrl: `/cover-${n}.jpg`, artistName: 'Singer', ...more })
const songs = (count) => Array.from({ length: count }, (_, i) => song(i + 1))
const playlist = (title, itsSongs = [song(1)], more) => ({ _id: title.toLowerCase().replaceAll(' ', '-'), title, coverUrl: '', songs: itsSongs, ...more })
const artist = { role: 'artist', artistVerification: { status: 'approved' } }
const never = () => new Promise(() => {})
const offline = () => { throw new AxiosError('Network Error', 'ERR_NETWORK') }

// The address and the Back button of the browser.
function Browser() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)} aria-label="Browser back">{pathname + search}</button>
}

describe('Library', () => {
  const { adapter } = apiClient.defaults
  const player = usePlayerStore.getState()
  const [road, gym] = [playlist('Road trip', songs(2)), playlist('Gym', [])]
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push(detail.message)

  // Long enough for every answer that is on its way.
  const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve) }))
  const show = async (address = '/library', user = {}) => {
    act(() => useAuthStore.setState({ user: { _id: 'sam', ...user } }))
    const page = render(
      <MemoryRouter initialEntries={['/home', address]} initialIndex={1}>
        <Browser />
        <Routes><Route path="/library" element={<Library />} /><Route path="*" element={null} /></Routes>
      </MemoryRouter>,
    )
    await settle()
    return page
  }

  const sheet = () => screen.queryByRole('dialog')
  const button = (name, place = screen) => place.queryByRole('button', { name })
  const press = async (name, place) => {
    fireEvent.click(button(name, place))
    await settle()
  }
  const pressInSheet = (name) => press(name, within(sheet()))
  const type = (value, field = screen.getByRole('searchbox')) => fireEvent.change(field, { target: { value } })
  const address = () => button('Browser back').textContent
  const titles = (list) => [...screen.getByRole('list', { name: list }).querySelectorAll('.song-name strong')].map((title) => title.textContent)
  const sent = (request) => requests.filter(([name]) => name === request).map(([, data]) => data)
  const refresh = async (source) => {
    window.dispatchEvent(new CustomEvent('library:refresh', { detail: { source } }))
    await settle()
  }

  // answers: the data, an error with its status and message, or a function that gives one of them.
  beforeEach(() => {
    answers = {
      'get /playlists/user': { playlists: [road, gym] },
      'get /likes/user': { songs: songs(3) }, // the oldest like first
      'get /music/my-songs': { songs: [song(8), song(9)] },
    }
    requests = []
    messages = []
    apiClient.defaults.adapter = async (config) => {
      const request = `${config.method} ${config.url}`
      requests.push([request, typeof config.data === 'string' ? JSON.parse(config.data) : config.data || config.params])
      const answer = answers[request]
      const data = (typeof answer === 'function' ? await answer(config) : answer) || {}
      if (data.status) throw new AxiosError('failed', 'ERR', config, null, { status: data.status, data })
      return { data, status: 200, headers: {}, config }
    }
    usePlayerStore.setState({ playTrack: vi.fn(), togglePlay: vi.fn(), toggleShuffle: vi.fn() })
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    cleanup()
    window.dispatchEvent(new CustomEvent('library:refresh')) // the page forgets the lists of its last visit
    window.removeEventListener('toast', onToast)
    localStorage.clear()
    usePlayerStore.setState(player, true)
    useAuthStore.setState({ user: null })
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  describe('the playlists', () => {
    it('come first, with the liked songs on top, and every row opens its playlist', async () => {
      await show()

      const rows = within(screen.getByRole('list', { name: 'Playlists' })).getAllByRole('link')
      expect(rows.map((row) => [row.getAttribute('href'), row.getAttribute('aria-label')])).toEqual([
        ['/playlists/liked', 'Liked songs, 3 songs'],
        ['/playlists/road-trip', 'Road trip, 2 songs'],
        ['/playlists/gym', 'Gym, No songs yet'],
      ])
    })

    it('have the cover of their first song until they get one of their own', async () => {
      answers['get /playlists/user'] = { playlists: [road, playlist('Eid', songs(1), { coverUrl: '/eid.jpg' })] }
      await show()

      expect(screen.getByRole('img', { name: 'Road trip' })).toHaveAttribute('src', '/cover-1.jpg')
      expect(screen.getByRole('img', { name: 'Eid' })).toHaveAttribute('src', '/eid.jpg')
    })

    it('carry the sign of YouTube when their picture comes from there', async () => {
      const video = song(1, { source: 'youtube' })
      answers['get /playlists/user'] = { playlists: [playlist('Road trip', [video]), playlist('Eid', [video], { coverUrl: '/eid.jpg' }), playlist('Gym', [song(2)])] }
      answers['get /likes/user'] = { songs: [video] } // its row has a heart and no picture
      await show()

      const rows = within(screen.getByRole('list', { name: 'Playlists' })).getAllByRole('listitem')
      expect(rows.map((row) => Boolean(within(row).queryByRole('img', { name: 'YouTube' })))).toEqual([false, true, false, false])
    })

    it('are all there, also when the server needs two answers for them', async () => {
      const many = Array.from({ length: 60 }, (_, i) => playlist(`Playlist ${i}`))
      answers['get /playlists/user'] = ({ params: { page, limit } }) => ({ playlists: many.slice((page - 1) * limit, page * limit), pagination: { totalPages: 2 } })
      await show()

      expect(sent('get /playlists/user').map(({ page }) => page)).toEqual([1, 2])
      expect(titles('Playlists')).toEqual(['Liked songs', ...many.map(({ title }) => title)])
    })
  })

  describe('the chips', () => {
    it('show one list at a time, without a request and without a new step for the Back button', async () => {
      await show()
      useLikesStore.getState().load() // the hearts were asked for on Home already
      await settle()
      requests = []

      await press('Liked')

      expect(button('Liked')).toHaveAttribute('aria-pressed', 'true')
      expect(button('Playlists')).toHaveAttribute('aria-pressed', 'false')
      expect(titles('Liked songs')).toEqual(['Song 3', 'Song 2', 'Song 1'])
      expect(screen.queryByRole('list', { name: 'Playlists' })).toBeNull()
      expect(address()).toBe('/library?show=liked')
      expect(requests).toEqual([])

      await press('Browser back')
      expect(address()).toBe('/home')
    })

    it('stand in the address, so the page opens at the same list again', async () => {
      await show('/library?show=liked')
      expect(titles('Liked songs')).toHaveLength(3)

      await press('Playlists')
      expect(address()).toBe('/library')
      expect(titles('Playlists')).toHaveLength(3)
    })

    it('have one more for an artist, with the way to the Artist Studio', async () => {
      await show('/library', artist)

      await press('Uploads')

      expect(titles('Your songs')).toEqual(['Song 8', 'Song 9'])
      expect(screen.getByRole('link', { name: 'Artist Studio' })).toHaveAttribute('href', '/artist')
    })

    it('have no songs of their own for a listener, and none is asked for', async () => {
      await show('/library?show=songs')

      expect(button('Uploads')).toBeNull()
      expect(button('Playlists')).toHaveAttribute('aria-pressed', 'true')
      expect(sent('get /music/my-songs')).toEqual([])
    })
  })

  describe('a new playlist', () => {
    const name = () => within(sheet()).getByRole('textbox', { name: 'Name of the playlist' })
    const cover = () => within(sheet()).getByLabelText('Cover, if you want one')
    const picture = new File(['x'], 'eid.png', { type: 'image/png' })
    const choose = (file) => fireEvent.change(cover(), { target: { files: [file] } })

    beforeEach(() => {
      answers['post /playlists'] = { playlist: playlist('Eid', []) }
      URL.createObjectURL = vi.fn(() => 'blob:eid')
      URL.revokeObjectURL = vi.fn()
    })
    afterEach(() => {
      cleanup() // before its functions go: the sheet gives the picture back
      delete URL.createObjectURL
      delete URL.revokeObjectURL
    })

    it('offers only pictures that the server takes', async () => {
      await show()
      await press('New playlist')

      expect(cover()).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp')
    })

    it('needs only a name, and opens at once', async () => {
      await show()
      await press('New playlist')
      expect(name()).toHaveFocus()

      type('  Eid ', name())
      await pressInSheet('Create')

      expect(sent('post /playlists')).toEqual([{ title: 'Eid' }])
      expect(address()).toBe('/playlists/eid')
    })

    it('can have a cover, which is seen before it is sent', async () => {
      await show()
      await press('New playlist')

      choose(picture)
      expect(sheet().querySelector('img')).toHaveAttribute('src', 'blob:eid')
      type('Eid', name())
      await pressInSheet('Create')

      const [form] = sent('post /playlists')
      expect(Object.fromEntries(form)).toEqual({ title: 'Eid', cover: picture })
      expect(address()).toBe('/playlists/eid')
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:eid')
    })

    it('is not sent with a name that is too short', async () => {
      await show()
      await press('New playlist')

      type(' E ', name())
      await pressInSheet('Create')

      expect(within(sheet()).getByRole('alert')).toHaveTextContent('The name needs at least 2 letters.')
      expect(name()).toHaveFocus()
      expect(sent('post /playlists')).toEqual([])
    })

    it('does not take a picture that is too large for the server', async () => {
      const large = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })
      Object.defineProperty(large, 'size', { value: 4 * 1024 * 1024 + 1 })
      await show()
      await press('New playlist')

      choose(large)

      expect(within(sheet()).getByRole('alert')).toHaveTextContent('This picture is larger than 4 MB. Choose a smaller one.')
      expect(sheet().querySelector('img')).toBeNull()
    })

    it.each([
      ['there is one with this name', { status: 409, message: 'Playlist already exists' }, 'You already have a playlist with this name.'],
      ['the server has a reason of its own', { status: 403, message: 'The demo account cannot upload files' }, 'The demo account cannot upload files'],
      ['the server does not answer', offline, 'The playlist was not created. Check your connection.'],
    ])('stays in the sheet when %s', async (reason, answer, text) => {
      answers['post /playlists'] = answer
      await show()
      await press('New playlist')

      type('Eid', name())
      await pressInSheet('Create')

      expect(within(sheet()).getByRole('alert')).toHaveTextContent(text)
      expect(name()).toHaveValue('Eid')
      expect(button('Create', within(sheet()))).toBeEnabled()
      expect(address()).toBe('/library')
    })

    it('is sent once, and does not open when the user has closed the sheet meanwhile', async () => {
      const { promise, resolve: answer } = Promise.withResolvers()
      const created = answers['post /playlists']
      answers['post /playlists'] = () => promise
      await show()
      await press('New playlist')
      type('Eid', name())
      await pressInSheet('Create')
      fireEvent.submit(name().form)
      await pressInSheet('Close')

      answer(created)
      await settle()

      expect(sent('post /playlists')).toHaveLength(1)
      expect(address()).toBe('/library')
    })
  })

  describe('the three dots', () => {
    it('play a playlist in its order', async () => {
      usePlayerStore.setState({ shuffleEnabled: true })
      await show()

      await press('More for Road trip')
      await pressInSheet('Play')

      const { playTrack, toggleShuffle } = usePlayerStore.getState()
      expect(playTrack).toHaveBeenCalledExactlyOnceWith(road.songs[0], road.songs, 0, { type: 'playlist', id: 'road-trip', label: 'Road trip' })
      expect(toggleShuffle).toHaveBeenCalledOnce()
      expect(sheet()).toBeNull()
    })

    it('open a playlist, where it can be renamed', async () => {
      await show()
      await press('More for Road trip')

      expect(within(sheet()).getByRole('link', { name: /Open/ })).toHaveAttribute('href', '/playlists/road-trip')
    })

    it('offer only what is possible', async () => {
      await show()

      await press('More for Gym')
      expect(button('Play', within(sheet()))).toBeNull()
      await pressInSheet('Close')

      await press('More for Liked songs')
      expect(button('Play', within(sheet()))).toBeInTheDocument()
      expect(button('Delete playlist', within(sheet()))).toBeNull()
    })

    it('delete a playlist only after a question', async () => {
      await show()

      await press('More for Gym')
      await pressInSheet('Delete playlist')
      expect(screen.getByRole('dialog', { name: 'Delete “Gym”?' })).toBeInTheDocument()
      expect(button('Cancel')).toHaveFocus()
      expect(sent('delete /playlists/gym')).toEqual([])

      answers['get /playlists/user'] = { playlists: [road] }
      await pressInSheet('Delete')
      expect(sent('delete /playlists/gym')).toHaveLength(1)
      expect(titles('Playlists')).toEqual(['Liked songs', 'Road trip'])
      expect(messages).toEqual(['Playlist deleted.'])
      expect(sheet()).toBeNull()
    })

    it('delete nothing after Cancel', async () => {
      await show()

      await press('More for Gym')
      await pressInSheet('Delete playlist')
      await pressInSheet('Cancel')

      expect(sheet()).toBeNull()
      expect(sent('delete /playlists/gym')).toEqual([])
      expect(titles('Playlists')).toContain('Gym')
    })

    it.each([
      ['refuses', { status: 500, message: 'The database is not there' }, 'The database is not there'],
      ['does not answer', offline, 'The playlist was not deleted. Check your connection.'],
    ])('keep the playlist and say why when the server %s', async (reason, answer, text) => {
      answers['delete /playlists/gym'] = answer
      await show()

      await press('More for Gym')
      await pressInSheet('Delete playlist')
      await pressInSheet('Delete')

      expect(within(sheet()).getByRole('alert')).toHaveTextContent(text)
      expect(button('Delete', within(sheet()))).toBeEnabled()
      expect(titles('Playlists')).toContain('Gym')
      expect(messages).toEqual([])
    })

    it('count a playlist as deleted when another window was faster', async () => {
      answers['delete /playlists/gym'] = { status: 404, message: 'Playlist not found' }
      await show()

      await press('More for Gym')
      await pressInSheet('Delete playlist')
      await pressInSheet('Delete')

      expect(titles('Playlists')).toEqual(['Liked songs', 'Road trip'])
      expect(messages).toEqual(['Playlist deleted.'])
    })
  })

  describe('the songs', () => {
    const newestFirst = [song(3), song(2), song(1)]
    const from = { type: 'playlist', id: 'liked', label: 'Liked songs' }
    const playing = (n, playbackContext = from) => ({ currentTrack: song(n), isStageOpen: true, isPlaying: true, playbackContext })
    const played = () => usePlayerStore.getState().playTrack.mock.calls

    it('play one after the other from the one that is tapped', async () => {
      await show('/library?show=liked')

      await press('Play Song 2 by Singer')

      expect(played()).toEqual([[song(2), newestFirst, 1, from]])
    })

    it('play all, in their order', async () => {
      usePlayerStore.setState({ shuffleEnabled: true })
      await show('/library?show=liked')
      expect(screen.getByText('3 songs')).toBeInTheDocument()

      await press('Play all')

      expect(played()).toEqual([[song(3), newestFirst, 0, from]])
      expect(usePlayerStore.getState().toggleShuffle).toHaveBeenCalledOnce()
    })

    it('stop with the same key, but only when they play from this list', async () => {
      await show('/library?show=liked')
      act(() => usePlayerStore.setState(playing(2)))

      await press('Pause')
      expect(usePlayerStore.getState().togglePlay).toHaveBeenCalledOnce()

      act(() => usePlayerStore.setState(playing(2, { type: 'album', id: 'hits', label: 'Hits' })))
      await press('Play all')
      expect(played()).toHaveLength(1)
    })

    it('are really mixed by the shuffle key, and never begin with the song that plays', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      await show('/library?show=liked')
      act(() => usePlayerStore.setState(playing(3)))

      await press('Shuffle')
      expect(played()).toEqual([[song(2), newestFirst, 1, from]])
      expect(usePlayerStore.getState().toggleShuffle).toHaveBeenCalledOnce()

      // Already on: another tap must not switch it off.
      act(() => usePlayerStore.setState({ shuffleEnabled: true }))
      Math.random.mockReturnValue(0.99)
      await press('Shuffle')
      expect(played().at(-1)).toEqual([song(1), newestFirst, 2, from])
      expect(usePlayerStore.getState().toggleShuffle).toHaveBeenCalledOnce()
    })

    it('of an artist play too', async () => {
      await show('/library?show=songs', artist)

      await press('Play all')

      expect(played()).toEqual([[song(8), [song(8), song(9)], 0, { type: 'artist', id: 'songs', label: 'Your songs' }]])
    })

    it('have a full heart, also when they were liked on another device', async () => {
      const page = await show()
      answers['get /likes/user'] = { songs: songs(1) }
      await useLikesStore.getState().load() // the hearts are asked for only once, by the first page that has some
      page.unmount()

      answers['get /likes/user'] = { songs: songs(3) }
      await show('/library?show=liked')

      expect(screen.getAllByRole('button', { name: 'Remove from library' })).toHaveLength(3)
    })
  })

  describe('a long list', () => {
    const names = ['Study', 'Gym', 'Brahmāstra', 'Old is gold', 'Coke Studio', 'Eid', 'Chai and rain', 'mehndi']
    const order = () => button(/change the order/)

    beforeEach(() => { answers['get /playlists/user'] = { playlists: names.map((name) => playlist(name)) } })

    it('has a search and an order, a short one does not need them', async () => {
      await show()
      expect(screen.getByRole('searchbox')).toBeInTheDocument()
      expect(order()).toBeInTheDocument()

      answers['get /playlists/user'] = { playlists: names.slice(1).map((name) => playlist(name)) }
      await refresh('playlists')
      expect(screen.queryByRole('searchbox')).toBeNull()
      expect(order()).toBeNull()
    })

    it.each([
      ['a part of the name', 'gol', ['Old is gold']],
      ['two words in any order', 'studio COKE', ['Coke Studio']],
      ['letters without their signs', 'brahmastra', ['Brahmāstra']],
      ['nothing but spaces', '  ', ['Liked songs', ...names]],
    ])('is searched with %s', async (what, text, found) => {
      await show()
      type(text)
      expect(titles('Playlists')).toEqual(found)
    })

    it('says when nothing is found, and is whole again after a tap on the cross', async () => {
      await show()

      type('zzz')
      expect(screen.getByRole('heading', { name: 'No match for “zzz”' })).toBeInTheDocument()

      await press('Clear search')
      expect(titles('Playlists')).toHaveLength(9)
      expect(screen.getByRole('searchbox')).toHaveFocus()
    })

    it('keeps the field while there are words in it, also when the list gets short', async () => {
      await show()
      type('gym')

      answers['get /playlists/user'] = { playlists: [gym] }
      await refresh('playlists')

      expect(screen.getByRole('searchbox')).toHaveValue('gym')
      expect(titles('Playlists')).toEqual(['Gym'])
    })

    it('goes from A to Z with the liked songs on top, also at the next visit', async () => {
      const sorted = ['Liked songs', 'Brahmāstra', 'Chai and rain', 'Coke Studio', 'Eid', 'Gym', 'mehndi', 'Old is gold', 'Study']
      const page = await show()
      expect(titles('Playlists')).toEqual(['Liked songs', ...names])

      await press('Newest first, change the order')
      expect(titles('Playlists')).toEqual(sorted)

      page.unmount()
      await show()
      expect(titles('Playlists')).toEqual(sorted)
      await press('A to Z, change the order')
      expect(titles('Playlists')).toEqual(['Liked songs', ...names])
    })

    it('of songs is searched by title and singer, and only the found ones play', async () => {
      const [atif] = [song(5, { artistName: 'Atif Aslam' })]
      answers['get /likes/user'] = { songs: [...songs(4), atif, song(6), song(7), song(8), song(9)] }
      await show('/library?show=liked')

      type('atif')
      expect(titles('Liked songs')).toEqual(['Song 5'])
      expect(screen.getByText('1 of 9 songs')).toBeInTheDocument()
      await press('Play all')
      expect(usePlayerStore.getState().playTrack).toHaveBeenCalledWith(atif, [atif], 0, expect.anything())

      type('song 7')
      expect(titles('Liked songs')).toEqual(['Song 7'])
    })

    it('forgets the words when another list is chosen', async () => {
      await show()
      type('gym')

      await press('Liked')

      expect(titles('Liked songs')).toHaveLength(3)
      expect(screen.queryByRole('searchbox')).toBeNull()
    })
  })

  describe('after a change', () => {
    it('only the list that changed is asked for again, and the old one stays until then', async () => {
      await show('/library?show=liked')
      const { promise, resolve: answer } = Promise.withResolvers()
      answers['get /likes/user'] = () => promise
      requests = []

      await refresh('likes')
      expect(requests.map(([request]) => request)).toEqual(['get /likes/user'])
      expect(titles('Liked songs')).toHaveLength(3)
      expect(screen.queryByRole('status', { name: 'Loading your library' })).toBeNull()

      answer({ songs: songs(4) })
      await settle()
      expect(titles('Liked songs')).toEqual(['Song 4', 'Song 3', 'Song 2', 'Song 1'])
    })

    it('an old answer that comes last does not count', async () => {
      await show('/library?show=liked')
      const { promise, resolve: answerOld } = Promise.withResolvers()
      answers['get /likes/user'] = () => promise
      await refresh('likes')
      answers['get /likes/user'] = { songs: songs(1) }
      await refresh('likes')

      answerOld({ songs: songs(2) })
      await settle()

      expect(titles('Liked songs')).toEqual(['Song 1'])
    })

    it('a heart that is taken away while the songs are on their way stays empty', async () => {
      const page = await show()
      await act(() => useLikesStore.getState().load())
      page.unmount()
      const { promise, resolve: answerOld } = Promise.withResolvers()
      answers['get /likes/user'] = () => promise
      answers['post /likes/unlike'] = never
      await show('/library?show=liked')

      fireEvent.click(screen.getAllByRole('button', { name: 'Remove from library' })[0])
      answerOld({ songs: songs(3) })
      await settle()

      expect(useLikesStore.getState().ids).toEqual(new Set(['song-1', 'song-2']))
    })

    it('a heart that was taken away just before the visit stays empty too', async () => {
      const [unlike, old] = [Promise.withResolvers(), Promise.withResolvers()]
      act(() => useAuthStore.setState({ user: { _id: 'sam' } }))
      await useLikesStore.getState().load()
      answers['post /likes/unlike'] = () => unlike.promise
      useLikesStore.getState().toggle('song-3')
      answers['get /likes/user'] = () => old.promise
      await show()

      answers['get /likes/user'] = { songs: songs(2) }
      unlike.resolve({})
      await settle()
      old.resolve({ songs: songs(3) })
      await settle()

      expect(useLikesStore.getState().ids).toEqual(new Set(['song-1', 'song-2']))
    })

    it('two hearts that are taken away one after the other both stay empty', async () => {
      await show('/library?show=liked')
      await settle()
      answers['post /likes/unlike'] = ({ data }) => (data.includes('song-2') ? never() : {})
      answers['get /likes/user'] = { songs: songs(2) } // song 2 is still on its way out

      const [third, second] = screen.getAllByRole('button', { name: 'Remove from library' })
      fireEvent.click(second)
      fireEvent.click(third)
      await settle()

      expect(titles('Liked songs')).toEqual(['Song 2', 'Song 1'])
      expect(useLikesStore.getState().ids).toEqual(new Set(['song-1']))
    })

    it('nothing jumps on the way back: the lists of the last visit are there at once', async () => {
      const page = await show()
      page.unmount()
      answers['get /playlists/user'] = never
      answers['get /likes/user'] = never

      await show()
      expect(titles('Playlists')).toEqual(['Liked songs', 'Road trip', 'Gym'])
      cleanup()

      // But not for somebody else on the same device.
      await show('/library', { _id: 'another' })
      expect(screen.queryByRole('list')).toBeNull()
    })
  })

  describe('without a list', () => {
    it('shows its places while it is on the way, and not that there is nothing', async () => {
      answers['get /likes/user'] = never
      await show()

      expect(screen.getByRole('status', { name: 'Loading your library' })).toBeInTheDocument()
      expect(screen.queryByRole('heading')).toBeNull()
    })

    it.each([
      ['the server refuses', { status: 500, message: 'The database is not there' }, 'The database is not there'],
      ['the server does not answer', offline, 'Your library did not load. Check your connection.'],
    ])('says why when %s, and Retry asks again', async (reason, answer, text) => {
      const playlists = answers['get /playlists/user']
      answers['get /playlists/user'] = answer
      await show()
      expect(screen.getByText(text)).toBeInTheDocument()
      expect(screen.queryByRole('status', { name: 'Loading your library' })).toBeNull()

      // A like asks only for the likes: the playlists are still missing.
      await refresh('likes')
      expect(screen.getByText(text)).toBeInTheDocument()

      answers['get /playlists/user'] = playlists
      await press('Retry')
      expect(screen.queryByText(text)).toBeNull()
      expect(titles('Playlists')).toHaveLength(3)
    })

    it('still shows the playlists when only the likes did not come', async () => {
      answers['get /likes/user'] = { status: 500, message: 'The likes are not there' }
      await show()

      expect(screen.getByText('The likes are not there')).toBeInTheDocument()
      expect(titles('Playlists')).toEqual(['Road trip', 'Gym'])
    })

    it('invites to a first playlist', async () => {
      answers['get /playlists/user'] = { playlists: [] }
      await show()

      const empty = screen.getByRole('heading', { name: 'No playlists yet' }).parentElement
      await press('New playlist', within(empty))

      expect(screen.getByRole('dialog', { name: 'New playlist' })).toBeInTheDocument()
    })

    it('shows where songs to like are', async () => {
      answers['get /likes/user'] = { songs: [] }
      await show('/library?show=liked')

      expect(screen.getByRole('heading', { name: 'No liked songs yet' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Find songs' })).toHaveAttribute('href', '/search')
      expect(button('Play all')).toBeNull()
    })

    it.each([
      ['has no song yet', { songs: [] }],
      ['is no artist any more, and the app does not know it yet', { status: 403, message: 'Artist only' }],
    ])('shows an artist who %s the way to the Artist Studio', async (who, answer) => {
      answers['get /music/my-songs'] = answer
      await show('/library?show=songs', artist)

      expect(screen.getByRole('heading', { name: 'No songs of yours yet' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Open Artist Studio' })).toHaveAttribute('href', '/artist')
    })
  })

  describe('My files', () => {
    const { load, add, remove } = useLocalSongsStore.getState()
    const file = { _id: 'local:1', source: 'local', title: 'Aadat', artistName: 'Atif Aslam', file: { id: 1 }, fileUrl: 'blob:x' }
    const showFiles = async (list, actions, user) => {
      useLocalSongsStore.setState({ load: async () => {}, ...actions })
      await show('/library?show=files', user)
      act(() => useLocalSongsStore.setState({ songs: list }))
    }
    const choose = async (chosen) => {
      fireEvent.change(screen.getByLabelText('Songs from this device'), { target: { files: chosen } })
      await settle()
    }
    afterEach(() => { act(() => useLocalSongsStore.setState({ load, add, remove, songs: undefined, owner: '', error: '' })) })

    it('shows how to begin, and tells what became of the chosen files', async () => {
      const adding = vi.fn().mockResolvedValue({ added: 2, twice: 1, refused: 0, failed: 0, isFull: false })
      useLocalSongsStore.setState({ load: async () => {}, add: adding })
      await show()
      act(() => useLocalSongsStore.setState({ songs: [] }))
      await press('My files')
      expect(address()).toBe('/library?show=files')
      expect(screen.getByRole('heading', { name: 'Play your own songs' })).toBeInTheDocument()

      const chosen = new File(['x'], 'one.mp3', { type: 'audio/mpeg' })
      await choose([chosen])

      expect(adding).toHaveBeenCalledWith([chosen])
      expect(messages).toEqual(['2 songs added. 1 song was here already.'])
    })

    it('says which files are missing, and why', async () => {
      const adding = vi.fn()
        .mockResolvedValueOnce({ added: 1, twice: 0, refused: 0, failed: 2, isFull: false })
        .mockResolvedValueOnce({ added: 0, twice: 0, refused: 0, failed: 0, isFull: true })
      await showFiles([file], { add: adding })

      await choose([new File(['x'], 'one.mp3')])
      await choose([new File(['x'], 'two.mp3')])

      expect(messages).toEqual(['1 song added. 2 songs could not be added. Close Saimify and try again. A private window keeps no files.', 'There is no room for more on this device.'])
    })

    it('does not sound as if the files were lost, when they cannot be read right now', async () => {
      answers['get /likes/user'] = { songs: [] }
      await showFiles([])
      expect(screen.getByRole('heading', { name: 'Play your own songs' })).toBeInTheDocument()

      act(() => useLocalSongsStore.setState({ error: 'Your files cannot be read right now.' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Your files cannot be read right now.')
      expect(screen.queryByRole('heading', { name: 'Play your own songs' })).toBeNull()

      await press('Liked')
      expect(screen.queryByRole('alert')).toBeNull()
      expect(screen.getByRole('heading', { name: 'No liked songs yet' })).toBeInTheDocument()
    })

    it('offers only what works without the server', async () => {
      const removing = vi.fn().mockResolvedValue()
      await showFiles([file], { remove: removing })

      expect(titles('My files')).toEqual(['Aadat'])
      expect(button('Add to library')).toBeNull()
      await press('More for Aadat')
      expect(within(sheet()).queryByText('Add to playlist')).toBeNull()
      await pressInSheet('Remove from My files')
      expect(removing).toHaveBeenCalledWith(file)
    })

    it('says in plain words that a song was not removed', async () => {
      await showFiles([file], { remove: vi.fn().mockRejectedValue(new Error('Internal error opening backing store')) })
      await press('More for Aadat')
      await pressInSheet('Remove from My files')

      expect(messages).toEqual(['The song was not removed. Try again.'])
    })

    it('belong to the user who looks at them, also when another one logs in in a second tab', async () => {
      const loading = vi.fn()
      await showFiles([file], { load: loading })
      expect(loading).toHaveBeenCalledTimes(1)

      act(() => useAuthStore.setState({ user: { _id: 'kim' } }))

      expect(screen.queryByText('Aadat')).toBeNull()
      expect(loading).toHaveBeenCalledTimes(2)
    })

    it('says how long they stay', async () => {
      await showFiles([file])
      expect(screen.getByText(/never uploaded/)).toHaveTextContent('Only on this device, never uploaded. They are gone when you clear the data of your browser.')
      cleanup()

      await showFiles([file], {}, { _id: 'visitor', isDemo: true })
      expect(screen.getByText(/never uploaded/)).toHaveTextContent('They are gone when the demo ends, or when you clear the data of your browser.')
    })

    // Each browser of an iPhone is a Safari inside, and only there "standalone" is known.
    it.each([
      ['in the browser of an iPhone', 'Apple Computer, Inc.', false, /after 7 days without a visit. Saimify on your Home Screen keeps/],
      ['in the app on its Home Screen', 'Apple Computer, Inc.', true, /your browser.$/],
      ['in Safari on a Mac', 'Apple Computer, Inc.', undefined, /after 7 days without a visit.$/],
      ['in Chrome', 'Google Inc.', undefined, /your browser.$/],
    ])('%s says what happens after a week', async (name, vendor, standalone, sentence) => {
      const whoMadeIt = vi.spyOn(navigator, 'vendor', 'get').mockReturnValue(vendor)
      if (standalone !== undefined) navigator.standalone = standalone
      onTestFinished(() => { delete navigator.standalone; whoMadeIt.mockRestore() })
      await showFiles([file])

      expect(screen.getByText(/never uploaded/).textContent).toMatch(sentence)
    })

    it('tells nothing to the next user about files of the one before', async () => {
      await showFiles([file], { add: vi.fn().mockResolvedValue(null) })
      await choose([new File(['x'], 'one.mp3')])

      expect(messages).toEqual([])
    })
  })
})
