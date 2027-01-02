import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { apiClient } from '@/api'
import { SongRow } from '@/components/song'
import { normalizeTrack } from '@/domain/media'
import { usePlayerStore } from '@/store'
import Player from './Player'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const video = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Video ${n}`, artistName: 'Singer', source: 'youtube', youtubeId: `video-id-0${n}`, coverUrl: `https://i.ytimg.com/vi/video-id-0${n}/hq720.jpg` })
const own = { _id: '688219d7e7af17ff2a2ee9aa', title: 'Own song' }

// The player of YouTube, as far as Saimify talks to it.
class FakePlayer {
  static last = null

  constructor(element, { events }) {
    FakePlayer.last = this
    this.element = element
    this.events = events
    this.calls = []
    this.time = 0
    queueMicrotask(() => events.onReady())
  }

  note(...call) { this.calls.push(call.join(' ')) }
  loadVideoById({ videoId }) { this.note('load', videoId) }
  cueVideoById({ videoId }) { this.note('cue', videoId) }
  playVideo() { this.note('play') }
  pauseVideo() { this.note('pause') }
  stopVideo() { this.note('stop') }
  seekTo(seconds) { this.note('seek', seconds); this.time = seconds }
  setVolume() {}
  mute() {}
  unMute() {}
  destroy() {}
  getDuration() { return 200 }
  getCurrentTime() { return this.time }
}

const PLAYING = 1
const PAUSED = 2
const ENDED = 0

describe('a YouTube song in the player', () => {
  const { adapter } = apiClient.defaults
  const store = () => usePlayerStore.getState()
  let requests
  let toasts
  const onToast = (event) => toasts.push(event.detail.message)

  const state = (value) => act(async () => { FakePlayer.last.events.onStateChange({ data: value }) })
  const broken = () => act(async () => { FakePlayer.last.events.onError({ data: 150 }) })
  const loaded = (track) => vi.waitFor(() => expect(FakePlayer.last.calls).toContain(`load ${track.youtubeId}`))

  const renderPlayer = () => render(<MemoryRouter><Player /></MemoryRouter>)
  const box = () => screen.getByRole('group', { name: 'YouTube video' })

  const play = async (track, queue) => {
    await act(async () => { store().playTrack(track, queue, queue ? queue.indexOf(track) : 0) })
  }

  beforeEach(() => {
    requests = []
    toasts = []
    apiClient.defaults.adapter = async (config) => {
      requests.push(config.url)
      return { data: { playCount: 1 }, status: 200, headers: {}, config }
    }
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    window.YT = { Player: FakePlayer }
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    act(() => store().resetPlayback())
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    delete window.YT
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('plays in the video, without asking our server and without the audio element', async () => {
    const { container } = renderPlayer()

    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    expect(store().isPlaying).toBe(true)
    expect(container.querySelector('audio').hasAttribute('src')).toBe(false)
    expect(requests.some((url) => url.includes('can-stream'))).toBe(false)
    expect(box()).toHaveClass('is-open')
    // Nothing may stop it again after it was told to play.
    expect(FakePlayer.last.calls).not.toContain('pause')
  })

  it('shows no empty video for a song that is only back from the saved queue', async () => {
    renderPlayer()

    await act(async () => { usePlayerStore.setState({ currentTrack: normalizeTrack(video(1)) }) })
    expect(box()).not.toHaveClass('is-open')

    await act(async () => { store().togglePlay() })
    expect(box()).toHaveClass('is-open')
  })

  it('can be closed: the video stops, and play opens it again', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    await act(async () => { screen.getByRole('button', { name: 'Close video' }).click() })

    expect(box()).not.toHaveClass('is-open')
    expect(FakePlayer.last.calls).toContain('stop')
    expect(store().isPlaying).toBe(false)
    expect(store().currentTrack.title).toBe('Video 1')

    await act(async () => { store().togglePlay() })
    expect(box()).toHaveClass('is-open')
    expect(FakePlayer.last.calls.filter((call) => call.startsWith('load'))).toHaveLength(2)
  })

  it('can be stopped from the player bar: video and player go away', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)
    expect(document.documentElement).toHaveAttribute('data-stage', 'video')

    await act(async () => { screen.getByRole('button', { name: 'Stop playback' }).click() })

    await vi.waitFor(() => expect(store().currentTrack).toBeNull())
    expect(document.documentElement).not.toHaveAttribute('data-stage')
    expect(store().isPlaying).toBe(false)
    expect(FakePlayer.last.calls).toContain('stop')
    expect(box()).not.toHaveClass('is-open')
    expect(screen.queryByRole('button', { name: 'Stop playback' })).toBeNull()
  })

  it('counts one play, also after pause and play', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))

    await state(PLAYING)
    await state(PAUSED)
    expect(store().isPlaying).toBe(false)
    await state(PLAYING)

    expect(store().isPlaying).toBe(true)
    expect(requests.filter((url) => url.startsWith('/music/play/'))).toHaveLength(1)
  })

  it('goes on to our own song and back', async () => {
    const queue = [video(1), own].map(normalizeTrack)
    const { container } = renderPlayer()
    const audio = container.querySelector('audio')

    await play(queue[0], queue)
    await loaded(video(1))
    await state(PLAYING)
    await state(ENDED)

    await vi.waitFor(() => expect(audio.src).toContain(`/music/stream/${own._id}`))
    expect(FakePlayer.last.calls).toContain('stop')
    expect(requests).toContain(`/music/can-stream/${own._id}`)
    expect(box()).not.toHaveClass('is-open')

    await act(async () => { await store().skipPrevious() })
    await vi.waitFor(() => expect(audio.hasAttribute('src')).toBe(false))
    await vi.waitFor(() => expect(FakePlayer.last.calls.filter((call) => call.startsWith('load'))).toHaveLength(2))
  })

  // Seen in Chrome: "next" loaded the second video and left it standing.
  it('is not stopped by the late "paused" of the video before', async () => {
    const queue = [video(1), video(2)].map(normalizeTrack)
    renderPlayer()
    await play(queue[0], queue)
    await loaded(video(1))
    await state(PLAYING)

    await act(async () => { await store().skipNext() })
    await loaded(video(2))
    const sent = FakePlayer.last.calls.length
    await state(PAUSED)

    expect(store().isPlaying).toBe(true)
    expect(FakePlayer.last.calls.slice(sent)).not.toContain('pause')
  })

  it('skips a video that YouTube refuses, and says so', async () => {
    const queue = [video(1), video(2)].map(normalizeTrack)
    renderPlayer()

    await play(queue[0], queue)
    await loaded(video(1))
    await broken()

    await loaded(video(2))
    expect(store().currentTrack.title).toBe('Video 2')
    expect(toasts).toContain('YouTube cannot play "Video 1" here.')
  })

  it('stops when every video of a repeating queue is refused', async () => {
    const queue = [video(1), video(2)].map(normalizeTrack)
    renderPlayer()
    act(() => usePlayerStore.setState({ repeatEnabled: true }))

    await play(queue[0], queue)
    await loaded(video(1))
    await broken()
    await loaded(video(2))
    await broken()

    await vi.waitFor(() => expect(store().isPlaying).toBe(false))
    expect(store().currentTrack.title).toBe('Video 2')
    act(() => usePlayerStore.setState({ repeatEnabled: false }))
  })

  it('pauses when the page is hidden, because it may not play in the background', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

    expect(FakePlayer.last.calls).toContain('pause')
    expect(store().isPlaying).toBe(false)
  })

  it('jumps in the video with the arrow keys on the time line', async () => {
    renderPlayer()
    await play({ ...video(1), duration: 200 })
    await loaded(video(1))
    await state(PLAYING)

    fireEvent.change(screen.getByRole('slider', { name: 'Seek' }), { target: { value: '31' } })

    expect(FakePlayer.last.calls).toContain('seek 31')
  })

  // The styles of the page, the sheets and the messages make room by this word.
  it('tells the page what there is: a video, a song, a waiting song or nothing', async () => {
    const { documentElement: page } = document
    const { unmount } = renderPlayer()
    expect(page).not.toHaveAttribute('data-stage')

    await play(video(1))
    expect(page).toHaveAttribute('data-stage', 'video')
    await play(own)
    expect(page).toHaveAttribute('data-stage', 'song')
    await play(video(1))
    await act(async () => { screen.getByRole('button', { name: 'Close video' }).click() })
    expect(page).toHaveAttribute('data-stage', 'bar')
    await act(async () => { screen.getByRole('button', { name: 'Close player' }).click() })
    await vi.waitFor(() => expect(page).not.toHaveAttribute('data-stage'))

    // The admin pages have no player.
    await play(video(1))
    unmount()
    expect(page).not.toHaveAttribute('data-stage')
  })

  describe('and the place of the page', () => {
    const isOpen = () => document.documentElement.dataset.stage === 'video'
    const FREE = 1000 // how far the page can be scrolled without the player
    const VIDEO = 220
    let place

    // jsdom has no layout. Like in a browser the page cannot stand further down than its end, also when it gets shorter.
    // On a phone the video is above the page and makes it longer, on a laptop it stands beside it.
    const open = (page, { at = 0, isPhone = true } = {}) => {
      place = at
      const go = (next) => { place = Math.min(Math.max(next, 0), FREE + (isPhone && isOpen() ? VIDEO : 0)) }
      Object.defineProperty(window, 'scrollY', { get: () => { go(place); return place }, configurable: true })
      vi.spyOn(window, 'scrollTo').mockImplementation((x, next) => go(next))
      vi.spyOn(window, 'scrollBy').mockImplementation((x, way) => go(window.scrollY + way))
      // Like in player.css: the video only has a height when the page knows that there is one.
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function height() {
        return this.matches('[data-stage="video"] .stage-video') ? VIDEO : 0
      })
      const style = document.head.appendChild(document.createElement('style'))
      style.textContent = isPhone ? '.stage.is-open { display: contents }' : ''
      onTestFinished(() => {
        style.remove()
        Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true })
      })
      render(<MemoryRouter>{page}<Player /></MemoryRouter>)
      // On its side a phone has the player beside the page.
      return { turn: () => act(async () => { style.textContent = ''; window.dispatchEvent(new Event('resize')) }) }
    }
    const press = (name) => act(async () => { screen.getByRole('button', { name }).click() })
    // Where the song stands on the screen: `top` px from the start of the page.
    const putSong = (top) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      return new DOMRect(0, this.closest('.song-row') ? top() - window.scrollY : 0, 320, 80)
    })
    const list = <main className="main-layout"><SongRow song={video(1)} songs={[video(1)]} /></main>

    it('stays when the video comes and goes', async () => {
      open(null, { at: 900 })

      await play(video(1))
      expect(place).toBe(900 + VIDEO)

      await press('Close video')
      expect(place).toBe(900)
    })

    it('stays at the end of the page too, which the browser moves itself when it gets shorter', async () => {
      open(null, { at: FREE })
      await play(video(1))
      expect(place).toBe(FREE + VIDEO)

      await play(own)
      expect(place).toBe(FREE)
    })

    it('stays when the next song comes on a phone that was turned on its side meanwhile', async () => {
      vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
      const { turn } = open(null, { at: 300 })
      await play(video(1))
      await turn()
      window.scrollTo(0, 600)

      await play(own)
      expect(place).toBe(600)
    })

    it('stays at the top of a phone: the player pushes the songs down', async () => {
      putSong(() => (isOpen() ? 300 + VIDEO : 300))
      open(list)
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
      const page = document.querySelector('main')
      page.animate = vi.fn()

      await press('Play Video 1 by Singer')
      expect(place).toBe(0)
      expect(page.animate.mock.calls.map(([[from]]) => from.transform)).toEqual([`translateY(${-VIDEO}px)`])
    })

    it('stays when the tapped song does, because something above it goes away as the player comes', async () => {
      putSong(() => 900)
      open(list, { at: 400 })

      await press('Play Video 1 by Singer')
      expect(place).toBe(400)
    })

    it('follows the tapped song on a laptop, where the list gets narrower and longer', async () => {
      putSong(() => (isOpen() ? 850 : 600))
      open(list, { isPhone: false })

      await press('Play Video 1 by Singer')
      expect(place).toBe(250)
    })

    it('stays at the top of a laptop when the player closes, and the big covers come back above the songs', async () => {
      putSong(() => (isOpen() ? 450 : 900))
      open(list, { isPhone: false })
      await play(video(1))

      await press('Close video')
      expect(place).toBe(0)
    })

    it('stays when the tapped song leaves its list, because it is the one that plays now', async () => {
      const Next = () => (usePlayerStore((state) => state.currentTrack?._id === own._id) ? null : <SongRow song={own} songs={[own]} />)
      open(<main><Next /></main>, { at: 400 })
      await play(video(1))

      await press(/^Play Own song/)
      expect(screen.queryByRole('button', { name: /^Play Own song/ })).toBeNull()
      expect(place).toBe(400)
    })

    it('is the top after a tap on a big cover, which is the player now', async () => {
      const Covers = () => (usePlayerStore((state) => state.isStageOpen) ? null : <button type="button" onClick={() => store().playTrack(video(1))}>Big cover</button>)
      open(<main><Covers /></main>, { at: 30 })

      await press('Big cover')
      expect(place).toBe(0)

      // The next song is not a tap on a cover: the page is read where it is.
      window.scrollTo(0, 400)
      await play(own)
      expect(place).toBe(400 - VIDEO)
    })
  })

  // Home puts its big covers away when the player opens, so the page gets longer and shorter in the same moment.
  it('keeps a tapped song where it is, also when more than the player changes above it', async () => {
    const isOpen = () => document.documentElement.dataset.stage === 'video'
    let scrolled = 0
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      return new DOMRect(0, this.closest('.song-row') ? (isOpen() ? 500 : 300) - scrolled : 0, 320, 80)
    })
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    vi.stubGlobal('scrollY', 900)
    render(<MemoryRouter><main><SongRow song={video(1)} songs={[video(1)]} /></main><Player /></MemoryRouter>)

    await act(async () => { screen.getByRole('button', { name: 'Play Video 1 by Singer' }).click() })
    expect(scrollBy.mock.calls).toEqual([[0, 200]])

    // A key of the player goes away itself. Then the songs below it stay.
    await act(async () => { screen.getByRole('button', { name: 'Close video' }).click() })
    expect(scrollBy.mock.calls).toEqual([[0, 200], [0, -200]])

    // Nobody has tapped when the player closes by itself. The song of an old tap is far away by then.
    await act(async () => { screen.getByRole('button', { name: 'Play Video 1 by Singer' }).click() })
    scrolled = 150
    await act(async () => usePlayerStore.getState().closeVideo())
    expect(scrollBy).toHaveBeenCalledTimes(3)
  })

  describe('rules of YouTube', () => {
    it('nothing of ours lies on the video: the cover waits behind the frame', async () => {
      renderPlayer()
      await play(video(1))
      await loaded(video(1))
      await state(PLAYING)

      // What comes later in the page lies on top.
      const [cover, frame, ...others] = box().children
      expect(cover).toHaveAttribute('src', video(1).coverUrl)
      expect([...frame.children]).toEqual([FakePlayer.last.element])
      expect(others).toEqual([])
    })

    describe('a tapped cover flies to the video', () => {
      const queue = [video(1), video(2)]
      const flight = () => document.querySelector('.flight')
      const tap = (title) => act(async () => { screen.getAllByRole('button', { name: `Play ${title} by Singer` }).at(-1).click() })

      // What jsdom leaves out: a movement that takes its time, and sizes.
      const showList = (heightOfVideo) => {
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
          return new DOMRect(0, 0, 160, this.matches('.stage-video') ? heightOfVideo : 90)
        })
        render(<MemoryRouter><Player />{queue.map((song) => <SongRow key={song._id} song={song} songs={queue} />)}</MemoryRouter>)
      }

      beforeEach(() => {
        vi.stubGlobal('matchMedia', () => ({ matches: false }))
        Element.prototype.animate = () => {
          const { promise, resolve } = Promise.withResolvers()
          return { playState: 'running', finished: promise, finish: resolve }
        }
      })

      afterEach(() => {
        delete Element.prototype.animate
        document.querySelectorAll('.flight').forEach((copy) => copy.remove())
      })

      it('but never over one that is there already', async () => {
        showList(90)

        await tap('Video 1')
        expect(flight()).toHaveAttribute('src', video(1).coverUrl)
        // It ends as soon as the video moves.
        await loaded(video(1))
        await state(PLAYING)
        expect(flight()).toBeNull()

        await tap('Video 2')
        expect(store().currentTrack.title).toBe('Video 2')
        expect(flight()).toBeNull()
      })

      it('and stays where it is when the place for the video has no height', async () => {
        showList(0)

        await tap('Video 1')

        expect(store().currentTrack.title).toBe('Video 1')
        expect(flight()).toBeNull()
      })
    })

    it('says where the video comes from, and leaves its title as it is', async () => {
      const title = 'Pasoori (Official Video) | Ali Sethi x Shae Gill | Coke Studio | Season 14 | Full HD 1080p'
      renderPlayer()
      await play({ ...video(1), title })

      expect(screen.getByText(title)).toHaveAttribute('title', title)
      expect(screen.getByRole('link', { name: 'This video on YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=video-id-01')
      expect(screen.getByRole('link', { name: 'YouTube terms' })).toHaveAttribute('href', 'https://www.youtube.com/t/terms')
      expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html')
    })
  })
})
