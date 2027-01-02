import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import Navbar from '@/components/layout/Navbar'
import MusicPlayer from '@/pages/user/MusicPlayer'
import { useAuthStore, usePlayerStore } from '@/store'
import Player from './Player'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = { _id: '688219d7e7af17ff2a2ee95d', title: 'First song', streamUrl: '/api/music/stream/688219d7e7af17ff2a2ee95d' }
const otherSong = { _id: '688219d7e7af17ff2a2ee95e', title: 'Second song' }

// jsdom plays nothing. In a browser the element knows by itself what the event tells.
const turn = (audio, type) => {
  Object.defineProperty(audio, 'paused', { value: type === 'pause', configurable: true })
  audio.dispatchEvent(new Event(type))
}

describe('Player', () => {
  const { adapter } = apiClient.defaults
  let play
  let pause
  let load

  // The second element of the player is loaded empty with every song, see store/mediaElement.js. Only files count.
  const filesLoaded = () => load.mock.contexts.filter((element) => element.hasAttribute('src')).length

  const renderPlayer = (path = '/home') => render(<MemoryRouter initialEntries={[path]}><Player /></MemoryRouter>)

  // jsdom loads no media, so this does what Chrome does: it pauses by itself.
  const failAt = (audio, seconds) => {
    Object.defineProperties(audio, {
      error: { value: { code: 2 }, configurable: true },
      currentTime: { value: seconds, writable: true, configurable: true },
    })
    return act(async () => {
      audio.dispatchEvent(new Event('error'))
      turn(audio, 'pause')
    })
  }

  beforeEach(() => {
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function reset() { this.currentTime = 0 })
  })

  afterEach(() => {
    act(() => usePlayerStore.getState().resetPlayback())
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('plays the very first song of a new user', async () => {
    const { container } = renderPlayer()
    const audio = container.querySelector('audio')

    await act(async () => { usePlayerStore.getState().playTrack(song) })
    await vi.waitFor(() => expect(play).toHaveBeenCalled())

    expect(screen.getByText('First song')).toBeInTheDocument()
    expect(audio.src).toContain(song.streamUrl)
    expect(play.mock.contexts[0]).toBe(audio)
    // Still the same element: a new one would play a second sound over the first.
    expect(container.querySelectorAll('audio')).toHaveLength(1)
    expect(container.querySelector('audio')).toBe(audio)
  })

  it('plays a song again after another one was refused', async () => {
    const { container } = renderPlayer()
    const audio = container.querySelector('audio')

    await act(async () => { usePlayerStore.getState().playTrack(song) })
    await vi.waitFor(() => expect(play).toHaveBeenCalled())
    // A browser keeps this address when src is removed, jsdom does not have it.
    Object.defineProperty(audio, 'currentSrc', { value: audio.src })

    const allow = apiClient.defaults.adapter
    apiClient.defaults.adapter = async () => { throw new Error('Daily limit reached') }
    await act(async () => { usePlayerStore.getState().playTrack(otherSong) })
    await vi.waitFor(() => expect(audio.hasAttribute('src')).toBe(false))

    apiClient.defaults.adapter = allow
    await act(async () => { usePlayerStore.getState().playTrack(song) })

    await vi.waitFor(() => expect(audio.src).toContain(song.streamUrl))
  })

  describe('when the rest of a song does not load', () => {
    const isPlaying = () => usePlayerStore.getState().isPlaying
    const toasts = []
    const onToast = (event) => toasts.push(event.detail.message)

    const renderPlaying = async () => {
      const { container } = renderPlayer()
      await act(async () => { usePlayerStore.getState().playTrack(song) })
      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      load.mockClear()
      return container.querySelector('audio')
    }

    beforeEach(() => {
      play.mockImplementation(async function start() { turn(this, 'play') })
      toasts.length = 0
      window.addEventListener('toast', onToast)
    })

    afterEach(() => window.removeEventListener('toast', onToast))

    it('gets a new link and goes on at the same place', async () => {
      const audio = await renderPlaying()

      await failAt(audio, 95)

      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      expect(filesLoaded()).toBe(1)
      expect(audio.currentTime).toBe(95)
      expect(toasts).toEqual([])
    })

    it('waits for the next press on play when the song was paused', async () => {
      const audio = await renderPlaying()
      act(() => turn(audio, 'pause'))

      await failAt(audio, 95)
      expect(load).not.toHaveBeenCalled()

      await act(async () => { usePlayerStore.getState().togglePlay() })
      await vi.waitFor(() => expect(filesLoaded()).toBe(1))
      expect(audio.currentTime).toBe(95)
    })

    it.each([['at once', false], ['after a moment of sound', true]])('stops with a message when it fails again at the same place %s', async (name, hasSound) => {
      const audio = await renderPlaying()

      await failAt(audio, 95)
      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      if (hasSound) act(() => turn(audio, 'playing'))
      await failAt(audio, 95)

      expect(toasts).toEqual(['This song cannot be played right now.'])
      expect(isPlaying()).toBe(false)
      expect(filesLoaded()).toBe(1)
    })
  })

  describe('which song plays', () => {
    const nextSong = { _id: '688219d7e7af17ff2a2ee95f', title: 'Third song' }
    const player = () => usePlayerStore.getState()
    const idOf = (config) => config.url.split('/').pop()
    let counted
    let held

    // Like a browser: the sound starts, and at the end it pauses by itself.
    const reachEnd = (audio) => act(async () => {
      turn(audio, 'pause')
      audio.dispatchEvent(new Event('ended'))
    })

    const renderPlaying = async (tracks) => {
      const { container } = renderPlayer()
      await act(async () => { player().playTrack(tracks[0], tracks, 0) })
      await vi.waitFor(() => expect(player().isPlaying).toBe(true))
      return container.querySelector('audio')
    }

    beforeEach(() => {
      counted = []
      held = {}
      play.mockImplementation(async function start() {
        if (!this.getAttribute('src')) return
        turn(this, 'play')
        this.dispatchEvent(new Event('playing'))
      })
      apiClient.defaults.adapter = async (config) => {
        const answer = { data: {}, status: 200, headers: {}, config }
        if (config.url.includes('/music/play/')) {
          counted.push(idOf(config))
          answer.data = { playCount: 33 }
        }
        if (config.url.includes('/can-stream/')) await held[idOf(config)]
        return answer
      }
    })

    afterEach(() => usePlayerStore.setState({ repeatEnabled: false, shuffleEnabled: false }))

    it('counts a song once, also after a pause', async () => {
      const audio = await renderPlaying([song])
      pause.mockClear()
      fireEvent.click(screen.getByRole('button', { name: 'Pause track' }))
      expect(pause.mock.contexts).toContain(audio)
      act(() => turn(audio, 'pause'))
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play track' })) })
      await vi.waitFor(() => expect(player().isPlaying).toBe(true))

      expect(counted).toEqual([song._id])
      await vi.waitFor(() => expect(player().currentTrack.playCount).toBe(33))
    })

    it('does not count a song again when it goes on with a new link', async () => {
      const audio = await renderPlaying([song])
      load.mockClear()

      await failAt(audio, 95)

      await vi.waitFor(() => expect(player().isPlaying).toBe(true))
      expect(filesLoaded()).toBe(1)
      expect(counted).toEqual([song._id])
    })

    it('does not count a song that may not be played', async () => {
      apiClient.defaults.adapter = async (config) => {
        if (config.url.includes('/can-stream/')) throw new Error('Daily limit reached')
        counted.push(config.url)
        return { data: {}, status: 200, headers: {}, config }
      }
      renderPlayer()
      counted = []
      await act(async () => { player().playTrack(song) })
      await vi.waitFor(() => expect(player().isPlaying).toBe(false))

      expect(counted.filter((url) => url.includes('/music/play/'))).toEqual([])
    })

    it('goes on with the next song, counts it, and stops after the last one', async () => {
      const audio = await renderPlaying([song, otherSong])

      await reachEnd(audio)
      await vi.waitFor(() => expect(audio.src).toContain(otherSong._id))
      await vi.waitFor(() => expect(counted).toEqual([song._id, otherSong._id]))

      await reachEnd(audio)
      expect(player().isPlaying).toBe(false)
      expect(counted).toEqual([song._id, otherSong._id])
    })

    it('counts a repeated song again', async () => {
      const audio = await renderPlaying([song])
      usePlayerStore.setState({ repeatEnabled: true })

      await reachEnd(audio)

      await vi.waitFor(() => expect(counted).toEqual([song._id, song._id]))
      expect(player().isPlaying).toBe(true)
    })

    it('plays the song that was chosen last, also when an older answer comes later', async () => {
      const audio = await renderPlaying([song])
      let answerForOtherSong
      held[otherSong._id] = new Promise((resolve) => { answerForOtherSong = resolve })

      await act(async () => { player().playTrack(otherSong) })
      await act(async () => { player().playTrack(nextSong) })
      await vi.waitFor(() => expect(audio.src).toContain(nextSong._id))
      await act(async () => { answerForOtherSong() })

      expect(player().currentTrack.title).toBe('Third song')
      expect(audio.src).toContain(nextSong._id)
      expect(counted).toEqual([song._id, nextSong._id])
    })

    it('goes on with the one after it, when a song of the queue was taken out of the app', async ({ onTestFinished }) => {
      const messages = []
      const onToast = ({ detail }) => messages.push(detail.message)
      window.addEventListener('toast', onToast)
      onTestFinished(() => window.removeEventListener('toast', onToast))
      const answer = apiClient.defaults.adapter
      const goneToo = { _id: '688219d7e7af17ff2a2ee960', title: 'Last song' }
      apiClient.defaults.adapter = async (config) => {
        if ([otherSong, goneToo].some(({ _id }) => config.url.endsWith(`/can-stream/${_id}`))) throw new AxiosError('failed', 'ERR', config, null, { status: 404, data: { message: 'Song not found' } })
        return answer(config)
      }

      const audio = await renderPlaying([song, otherSong, nextSong, goneToo])
      await reachEnd(audio)
      await vi.waitFor(() => expect(audio.src).toContain(nextSong._id))
      expect(player().isPlaying).toBe(true)
      expect(messages).toEqual(['"Second song" is not in Saimify any more.'])

      // Nothing comes after it: then the music is over.
      await reachEnd(audio)
      await vi.waitFor(() => expect(messages).toHaveLength(2))
      expect(player().isPlaying).toBe(false)
    })
  })

  it('shows nothing before a song is chosen', () => {
    renderPlayer()

    expect(screen.queryByRole('button')).toBeNull()
  })

  describe('the saved queue', () => {
    const bar = () => screen.queryByRole('region', { name: 'Continue listening' })
    let requests
    let arrive

    // The saved queue comes when arrive() is called.
    beforeEach(() => {
      const isHere = new Promise((resolve) => { arrive = resolve })
      const saved = { '/queue/current': { song: otherSong, currentIndex: 0 }, '/queue/all': { queue: [otherSong, song] } }
      requests = []
      apiClient.defaults.adapter = async (config) => {
        requests.push(`${config.method} ${config.url}`)
        if (saved[config.url]) await isHere
        return { data: saved[config.url] || {}, status: 200, headers: {}, config }
      }
      useAuthStore.setState({ isAuthenticated: true })
    })

    afterEach(() => act(() => useAuthStore.setState({ isAuthenticated: false })))

    it('brings back the last song, which waits in a small bar until it is played', async () => {
      renderPlayer()
      await act(async () => { arrive() })
      await vi.waitFor(() => expect(bar()).toHaveTextContent('Second song'))
      expect(play).not.toHaveBeenCalled()

      fireEvent.click(within(bar()).getByRole('button', { name: 'Play track' }))

      await vi.waitFor(() => expect(play).toHaveBeenCalled())
      expect(bar()).toBeNull()
      expect(within(screen.getByRole('region', { name: 'Player' })).getByText('Second song')).toBeInTheDocument()
    })

    it('forgets the song when the small bar is closed', async () => {
      renderPlayer()
      await act(async () => { arrive() })
      await vi.waitFor(() => expect(bar()).toBeInTheDocument())

      fireEvent.click(within(bar()).getByRole('button', { name: 'Close player' }))

      expect(bar()).toBeNull()
      await vi.waitFor(() => expect(requests).toContain('delete /queue/clear'))
    })

    it('has no small bar on the page of the player, which has its own play button', async () => {
      renderPlayer('/player')
      await act(async () => { arrive() })

      await vi.waitFor(() => expect(usePlayerStore.getState().currentTrack?.title).toBe('Second song'))
      expect(bar()).toBeNull()
      expect(document.documentElement).not.toHaveAttribute('data-stage')
    })

    it('never takes the place of a song that was started while it was loading', async () => {
      renderPlayer()
      await act(async () => { usePlayerStore.getState().playTrack(song) })
      expect(usePlayerStore.getState().loadingQueue).toBe(true)

      await act(async () => { arrive() })
      await vi.waitFor(() => expect(usePlayerStore.getState().loadingQueue).toBe(false))

      expect(screen.getByText('First song')).toBeInTheDocument()
      expect(usePlayerStore.getState().currentTrack.title).toBe('First song')
      expect(usePlayerStore.getState().queue.map((entry) => entry.title)).toEqual(['First song'])
    })
  })

  describe('the time line', () => {
    const line = () => screen.getByRole('slider', { name: 'Seek' })
    const reach = (audio, seconds) => act(() => {
      audio.currentTime = seconds
      audio.dispatchEvent(new Event('timeupdate'))
    })

    // What jsdom leaves out: the file has arrived and is 200 seconds long.
    const renderLoaded = async () => {
      const { container } = renderPlayer()
      const audio = container.querySelector('audio')
      Object.defineProperties(audio, { duration: { value: 200 }, readyState: { value: 1 } })
      await act(async () => { usePlayerStore.getState().playTrack(song) })
      await vi.waitFor(() => expect(play).toHaveBeenCalled())
      act(() => { audio.dispatchEvent(new Event('loadedmetadata')) })
      reach(audio, 30.4)
      return audio
    }

    it('shows where the song is, for the eye and for a screen reader', async () => {
      await renderLoaded()

      expect(screen.getByText('0:30')).toBeInTheDocument()
      expect(screen.getByText('-2:49')).toBeInTheDocument()
      expect(line()).toHaveAttribute('aria-valuetext', '0:30 of 3:20')
    })

    it('moves the song five seconds with each press of an arrow key', async () => {
      const audio = await renderLoaded()

      fireEvent.keyDown(line(), { key: 'ArrowRight' })
      fireEvent.keyDown(line(), { key: 'ArrowRight' })
      expect(audio.currentTime).toBeCloseTo(40.4)

      fireEvent.keyDown(line(), { key: 'ArrowLeft' })
      expect(audio.currentTime).toBeCloseTo(35.4)

      fireEvent.keyDown(line(), { key: 'ArrowLeft', altKey: true }) // the way back in the browser
      expect(audio.currentTime).toBeCloseTo(35.4)
    })

    // Home, End and Page change the value of the line, and no finger is on it.
    it('goes where the other keys lead', async () => {
      const audio = await renderLoaded()

      fireEvent.change(line(), { target: { value: '31' } })

      expect(audio.currentTime).toBe(31)
    })

    it('follows the finger, and the song jumps once when the finger lets go', async () => {
      const audio = await renderLoaded()

      fireEvent.pointerDown(line(), { pointerId: 1 })
      fireEvent.change(line(), { target: { value: '120' } })
      reach(audio, 31)
      expect(line()).toHaveValue('120')
      expect(audio.currentTime).toBe(31)

      fireEvent.pointerUp(line(), { pointerId: 1 })
      expect(audio.currentTime).toBe(120)

      act(() => { audio.dispatchEvent(new Event('seeked')) })
      reach(audio, 121)
      expect(line()).toHaveValue('121')
    })

    // Seen in Chrome: a thumb that scrolled the page from here made the song jump from 0:03 to 2:24.
    it('leaves the song alone when the browser takes the finger to scroll the page', async () => {
      const audio = await renderLoaded()
      const jumpTo = vi.fn()
      Object.defineProperty(audio, 'currentTime', { get: () => 30.4, set: jumpTo })

      fireEvent.pointerDown(line(), { pointerId: 1 })
      fireEvent.change(line(), { target: { value: '144' } })
      fireEvent.pointerCancel(line(), { pointerId: 1 })

      expect(jumpTo).not.toHaveBeenCalled()
      expect(screen.getByText('0:30')).toBeInTheDocument()
    })
  })

  describe('what comes next', () => {
    const thirdSong = { _id: '688219d7e7af17ff2a2ee95f', title: 'Third song' }
    const queue = [song, otherSong, thirdSong]
    const nextSongs = (place) => within(place).queryAllByRole('button', { name: /^Play .+ by / }).map((button) => button.querySelector('strong').textContent)

    const Address = () => <output>{useLocation().pathname}</output>
    const renderPlaying = async () => {
      render(<MemoryRouter initialEntries={['/home']}><Player /><Address /></MemoryRouter>)
      await act(async () => { usePlayerStore.getState().playTrack(song, queue, 0) })
    }

    it('is a list: a tap plays from there, the cross takes a song out', async () => {
      await renderPlaying()
      const list = screen.getByRole('region', { name: 'Up next' })
      expect(nextSongs(list)).toEqual(['Second song', 'Third song'])

      await act(async () => { fireEvent.click(within(list).getByRole('button', { name: 'Remove Second song from the queue' })) })
      await vi.waitFor(() => expect(nextSongs(list)).toEqual(['Third song']))
      expect(usePlayerStore.getState().currentTrack.title).toBe('First song')

      await act(async () => { fireEvent.click(within(list).getByRole('button', { name: /^Play Third song/ })) })
      expect(usePlayerStore.getState().currentTrack.title).toBe('Third song')
      expect(screen.queryByRole('region', { name: 'Up next' })).toBeNull()
    })

    it('opens in a sheet on a phone, and a playlist can be chosen there', async () => {
      await renderPlaying()

      fireEvent.click(screen.getByRole('link', { name: 'Queue and more' }))
      const sheet = screen.getByRole('dialog', { name: 'Queue' })
      expect(nextSongs(sheet)).toEqual(['Second song', 'Third song'])

      await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Add to playlist' })) })
      expect(within(sheet).getByRole('heading', { name: 'Add to playlist' })).toBeInTheDocument()
      expect(within(sheet).getByRole('button', { name: 'New playlist' })).toBeInTheDocument()

      fireEvent.click(within(sheet).getByRole('button', { name: 'Back to the queue' }))
      expect(nextSongs(sheet)).toEqual(['Second song', 'Third song'])

      await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Close' })) })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent('/home')
    })

    it('puts the song into the playlist that played when the choice was opened, not the next one', async () => {
      const road = { _id: 'road', title: 'Road trip', songs: [] }
      const sent = []
      apiClient.defaults.adapter = async (config) => {
        if (config.url === '/playlists/add-song') sent.push(JSON.parse(config.data))
        const data = { '/playlists/user': { playlists: [road] }, '/playlists/add-song': { playlist: road } }[config.url] || {}
        return { data, status: 200, headers: {}, config }
      }
      await renderPlaying()
      fireEvent.click(screen.getByRole('link', { name: 'Queue and more' }))
      await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add to playlist' })) })
      const list = await screen.findByRole('button', { name: /Road trip/ })

      // The song is over in this moment.
      await act(async () => { await usePlayerStore.getState().skipNext() })
      await act(async () => { fireEvent.click(list) })

      expect(sent).toEqual([{ playlistId: 'road', songId: song._id }])
    })

    it('names the song that shuffle picks, also one that stands before', async ({ onTestFinished }) => {
      usePlayerStore.setState({ shuffleEnabled: true })
      onTestFinished(() => usePlayerStore.setState({ shuffleEnabled: false }))
      vi.spyOn(Math, 'random').mockReturnValue(0) // the first song of the queue
      await renderPlaying()
      await act(async () => { usePlayerStore.getState().playTrack(thirdSong, queue, 2) })
      fireEvent.click(screen.getByRole('link', { name: 'Queue and more' }))
      const sheet = screen.getByRole('dialog')
      expect(within(sheet).queryByText(/^Nothing comes after this song/)).toBeNull()
      const named = nextSongs(sheet)

      await act(async () => { await usePlayerStore.getState().skipNext() })

      expect(named).toContain(usePlayerStore.getState().currentTrack.title)
    })

    it('shows what was added by hand before the songs that shuffle picks from', async ({ onTestFinished }) => {
      usePlayerStore.setState({ shuffleEnabled: true })
      onTestFinished(() => usePlayerStore.setState({ shuffleEnabled: false }))
      await renderPlaying()
      act(() => usePlayerStore.setState({ wanted: [thirdSong._id] }))

      const list = screen.getByRole('region', { name: 'Up next' })
      expect(within(list).getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Up next', 'Shuffled from these'])
      expect(nextSongs(list)).toEqual(['Third song', 'Second song'])
    })

    it('has the keys in its sheet that the stage of a phone has no room for', async () => {
      await renderPlaying()
      fireEvent.click(screen.getByRole('link', { name: 'Queue and more' }))
      const press = (name) => act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name })) })
      const { progress: place } = usePlayerStore.getState()

      await press('Skip forward 30 seconds')
      expect(usePlayerStore.getState().progress).toBe(place + 30)
      await press('Rewind 10 seconds')
      expect(usePlayerStore.getState().progress).toBe(place + 20)

      await press('Repeat')
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Repeat' })).toHaveAttribute('aria-pressed', 'true')
      await press('Repeat')
      expect(usePlayerStore.getState().repeatEnabled).toBe(false)
    })

    it('opens the page of the player on a laptop', async () => {
      vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(min-width: 1025px)' }))
      await renderPlaying()

      fireEvent.click(screen.getByRole('link', { name: 'Queue and more' }))

      expect(screen.getByRole('status')).toHaveTextContent('/player')
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  describe('its page', () => {
    const band = { _id: 'band', username: 'Band' }
    const ownSong = { ...song, artist: band }
    const button = (name) => screen.queryByRole('button', { name })
    const show = () => render(<MemoryRouter initialEntries={['/player']}><Navbar /><MusicPlayer /><Player /></MemoryRouter>)

    afterEach(() => act(() => useAuthStore.setState({ isAuthenticated: false })))

    it('shows the way to a song when there is none, under one heading', async () => {
      useAuthStore.setState({ isAuthenticated: true })
      show()
      await act(async () => {})

      expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Player'])
      expect(screen.getByText('Nothing is playing')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Find a song' })).toHaveAttribute('href', '/home')
    })

    it('shows a song that waits with a big play button, until it plays on the stage', async () => {
      usePlayerStore.setState({ currentTrack: ownSong, queue: [ownSong] })
      show()
      expect(screen.getByRole('heading', { name: 'First song' })).toBeInTheDocument()

      await act(async () => { fireEvent.click(button('Play')) })

      await vi.waitFor(() => expect(play).toHaveBeenCalled())
      expect(button('Play')).toBeNull()
      expect(screen.getAllByText('First song')).toHaveLength(1)
    })

    it('has more songs of the artist and a download, but not for a video', async () => {
      apiClient.defaults.adapter = async (config) => ({ data: config.url === '/music/artist/band/songs' ? { songs: [ownSong, otherSong] } : {}, status: 200, headers: {}, config })
      usePlayerStore.setState({ currentTrack: ownSong, queue: [ownSong] })
      show()
      const more = await screen.findByRole('region', { name: 'More by Band' })
      expect(within(more).getAllByRole('listitem').map((row) => row.querySelector('strong').textContent)).toEqual(['Second song'])
      expect(button('Download')).toBeEnabled()

      await act(async () => { usePlayerStore.setState({ currentTrack: { ...ownSong, _id: 'video', source: 'youtube', youtubeId: 'abc' } }) })

      expect(screen.queryByRole('region', { name: /^More by/ })).toBeNull()
      expect(button('Download')).toBeNull()
    })

    it('names the account of the other songs, and leaves out those that come next anyway', async () => {
      const piece = (n) => ({ _id: `piece-${n}`, title: `Piece ${n}`, artistName: `Pianist ${n}`, artist: { _id: 'musopen', username: 'Musopen' }, createdAt: '2027-01-01T12:00:00Z' })
      const pieces = [1, 2, 3].map(piece)
      apiClient.defaults.adapter = async (config) => ({ data: config.url === '/music/artist/musopen/songs' ? { songs: pieces } : {}, status: 200, headers: {}, config })
      usePlayerStore.setState({ currentTrack: pieces[0], queue: pieces.slice(0, 2) })
      show()

      const more = await screen.findByRole('region', { name: 'More by Musopen' })
      expect(within(more).getAllByRole('listitem').map((row) => row.querySelector('strong').textContent)).toEqual(['Piece 3'])
      // It is the day of the upload. Nobody here knows when the song was released.
      expect(screen.getByText('January 1, 2027').previousSibling).toHaveTextContent('Added')
    })

    it('keeps the other songs of the account after a tap on one of them', async () => {
      const pieces = [1, 2, 3].map((n) => ({ _id: `piece-${n}`, title: `Piece ${n}`, artist: { _id: 'musopen', username: 'Musopen' } }))
      apiClient.defaults.adapter = async (config) => ({ data: config.url === '/music/artist/musopen/songs' ? { songs: pieces } : {}, status: 200, headers: {}, config })
      usePlayerStore.setState({ currentTrack: pieces[0], queue: [pieces[0]] })
      show()
      const titles = (name) => [...(screen.queryByRole('region', { name })?.querySelectorAll('li strong') || [])].map((title) => title.textContent)
      await screen.findByRole('region', { name: 'More by Musopen' })

      await act(async () => { fireEvent.click(button('Play Piece 3 by Musopen')) })
      expect(usePlayerStore.getState().currentTrack.title).toBe('Piece 3')
      expect(titles('More by Musopen')).toEqual(['Piece 1', 'Piece 2'])

      // Shuffle picks from all of them, so all of them come next.
      await act(async () => { usePlayerStore.setState({ shuffleEnabled: true }) })
      expect(titles('More by Musopen')).toEqual([])
    })

    it('has no hint to "Add to queue" for a file of the device, whose menu does not have it', async () => {
      usePlayerStore.setState({ currentTrack: ownSong, queue: [ownSong] })
      show()
      const note = () => screen.getByText(/^Nothing comes after this song/).textContent
      expect(note()).toContain('Add to queue')

      await act(async () => { usePlayerStore.setState({ currentTrack: { _id: 'local:1', source: 'local', title: 'one' } }) })

      expect(note()).toBe('Nothing comes after this song.')
    })

    it('gives the file the name of the song, in the letters of the song', async ({ onTestFinished }) => {
      const names = []
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push(this.download) })
      vi.stubGlobal('fetch', async () => new Response('the sound'))
      Object.assign(window.URL, { createObjectURL: () => 'blob:song', revokeObjectURL() {} })
      onTestFinished(() => { delete window.URL.createObjectURL; delete window.URL.revokeObjectURL })
      const first = { ...song, source: 'upload' }
      usePlayerStore.setState({ currentTrack: first, queue: [first] })
      show()

      for (const title of ['Tum Hi Ho', 'دل دل پاکستان']) {
        act(() => usePlayerStore.setState({ currentTrack: { ...first, title } }))
        await act(async () => { fireEvent.click(button('Download')) })
      }

      await vi.waitFor(() => expect(names).toEqual(['tum-hi-ho.mp3', 'دل-دل-پاکستان.mp3']))
    })

    it('says why a song cannot be downloaded', async () => {
      const heard = vi.fn()
      window.addEventListener('toast', heard, { once: true })
      apiClient.defaults.adapter = async (config) => {
        if (config.url.includes('/download/')) throw new AxiosError('failed', 'ERR', config, null, { status: 403, data: {} })
        return { data: {}, status: 200, headers: {}, config }
      }
      usePlayerStore.setState({ currentTrack: song, queue: [song] })
      show()

      await act(async () => { fireEvent.click(button('Download')) })

      await vi.waitFor(() => expect(heard).toHaveBeenCalled())
      expect(heard.mock.lastCall[0].detail.message).toMatch(/Pro plan/)
    })
  })

  // Play and next must stay in reach while the page moves up under the title.
  it('puts pause and next beside the title when the keys have scrolled away', async ({ onTestFinished }) => {
    let scrollKeys
    vi.stubGlobal('IntersectionObserver', class extends IntersectionObserver {
      constructor(tell) {
        super()
        scrollKeys = (visible) => act(() => tell([{ intersectionRatio: visible }]))
      }
    })
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = '.stage-title { position: sticky }'
    onTestFinished(() => style.remove())
    renderPlayer()
    await act(async () => { usePlayerStore.getState().playTrack(song, [song, otherSong], 0) })
    expect(screen.queryByRole('button', { name: 'Next song' })).toBeNull()

    scrollKeys(0.2)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next song' })) })
    expect(usePlayerStore.getState().currentTrack.title).toBe('Second song')

    scrollKeys(1)
    expect(screen.queryByRole('button', { name: 'Next song' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Queue and more' })).toBeInTheDocument()
  })
})
