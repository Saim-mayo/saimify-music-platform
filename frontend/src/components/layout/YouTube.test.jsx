import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import YouTubeStage from '@/components/player/YouTubeStage'
import { usePlayerStore } from '@/store'
import { normalizeTrack } from '@/domain/media'
import BottomPlayer from './BottomPlayer'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const video = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Video ${n}`, source: 'youtube', youtubeId: `video-id-0${n}` })
const own = { _id: '688219d7e7af17ff2a2ee9aa', title: 'Own song' }

// The player of YouTube, as far as Saimify talks to it.
class FakePlayer {
  static last = null

  constructor(element, { events }) {
    FakePlayer.last = this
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

  const renderPlayer = () => render(
    <MemoryRouter>
      <BottomPlayer />
      <YouTubeStage />
    </MemoryRouter>,
  )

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
  })

  it('plays in the video, without asking our server and without the audio element', async () => {
    const { container } = renderPlayer()

    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    expect(store().isPlaying).toBe(true)
    expect(container.querySelector('audio').hasAttribute('src')).toBe(false)
    expect(requests.some((url) => url.includes('can-stream'))).toBe(false)
    expect(screen.getByLabelText('YouTube video')).toHaveClass('is-open')
    // Nothing may stop it again after it was told to play.
    expect(FakePlayer.last.calls).not.toContain('pause')
  })

  it('shows no empty video for a song that is only back from the saved queue', async () => {
    renderPlayer()

    await act(async () => { usePlayerStore.setState({ currentTrack: normalizeTrack(video(1)) }) })
    expect(screen.getByLabelText('YouTube video')).not.toHaveClass('is-open')

    await act(async () => { store().togglePlay() })
    expect(screen.getByLabelText('YouTube video')).toHaveClass('is-open')
  })

  it('can be closed: the video stops, and play opens it again', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    await act(async () => { screen.getByRole('button', { name: 'Close video' }).click() })

    expect(screen.getByLabelText('YouTube video')).not.toHaveClass('is-open')
    expect(FakePlayer.last.calls).toContain('stop')
    expect(store().isPlaying).toBe(false)
    expect(store().currentTrack.title).toBe('Video 1')

    await act(async () => { store().togglePlay() })
    expect(screen.getByLabelText('YouTube video')).toHaveClass('is-open')
    expect(FakePlayer.last.calls.filter((call) => call.startsWith('load'))).toHaveLength(2)
  })

  it('can be stopped from the player bar: video and player go away', async () => {
    renderPlayer()
    await play(video(1))
    await loaded(video(1))
    await state(PLAYING)

    await act(async () => { screen.getByRole('button', { name: 'Stop playback' }).click() })

    await vi.waitFor(() => expect(store().currentTrack).toBeNull())
    expect(store().isPlaying).toBe(false)
    expect(FakePlayer.last.calls).toContain('stop')
    expect(screen.getByLabelText('YouTube video')).not.toHaveClass('is-open')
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
    expect(screen.getByLabelText('YouTube video')).not.toHaveClass('is-open')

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
})
