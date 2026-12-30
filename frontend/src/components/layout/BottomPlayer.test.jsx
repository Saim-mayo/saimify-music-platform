import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { usePlayerStore } from '@/store'
import BottomPlayer from './BottomPlayer'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = { _id: '688219d7e7af17ff2a2ee95d', title: 'First song', streamUrl: '/api/music/stream/688219d7e7af17ff2a2ee95d' }
const otherSong = { _id: '688219d7e7af17ff2a2ee95e', title: 'Second song' }

describe('BottomPlayer', () => {
  const { adapter } = apiClient.defaults
  let play
  let load

  // jsdom loads no media, so this does what Chrome does: it pauses by itself.
  const failAt = (audio, seconds) => {
    Object.defineProperties(audio, {
      error: { value: { code: 2 }, configurable: true },
      currentTime: { value: seconds, writable: true, configurable: true },
    })
    return act(async () => {
      audio.dispatchEvent(new Event('error'))
      audio.dispatchEvent(new Event('pause'))
    })
  }

  beforeEach(() => {
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function reset() { this.currentTime = 0 })
  })

  afterEach(() => {
    act(() => usePlayerStore.getState().resetPlayback())
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  it('plays the very first song of a new user', async () => {
    const { container } = render(<MemoryRouter><BottomPlayer /></MemoryRouter>)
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
    const { container } = render(<MemoryRouter><BottomPlayer /></MemoryRouter>)
    const audio = container.querySelector('audio')

    await act(async () => { usePlayerStore.getState().playTrack(song) })
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(1))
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
      const { container } = render(<MemoryRouter><BottomPlayer /></MemoryRouter>)
      await act(async () => { usePlayerStore.getState().playTrack(song) })
      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      load.mockClear()
      return container.querySelector('audio')
    }

    beforeEach(() => {
      play.mockImplementation(async function start() { this.dispatchEvent(new Event('play')) })
      toasts.length = 0
      window.addEventListener('toast', onToast)
    })

    afterEach(() => window.removeEventListener('toast', onToast))

    it('gets a new link and goes on at the same place', async () => {
      const audio = await renderPlaying()

      await failAt(audio, 95)

      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      expect(load).toHaveBeenCalledTimes(1)
      expect(audio.currentTime).toBe(95)
      expect(toasts).toEqual([])
    })

    it('waits for the next press on play when the song was paused', async () => {
      const audio = await renderPlaying()
      act(() => { audio.dispatchEvent(new Event('pause')) })

      await failAt(audio, 95)
      expect(load).not.toHaveBeenCalled()

      await act(async () => { usePlayerStore.getState().togglePlay() })
      await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1))
      expect(audio.currentTime).toBe(95)
    })

    it('stops with a message when it fails again at the same place', async () => {
      const audio = await renderPlaying()

      await failAt(audio, 95)
      await vi.waitFor(() => expect(isPlaying()).toBe(true))
      await failAt(audio, 95)

      expect(toasts).toEqual(['This song cannot be played right now.'])
      expect(isPlaying()).toBe(false)
      expect(load).toHaveBeenCalledTimes(1)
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
      audio.dispatchEvent(new Event('pause'))
      audio.dispatchEvent(new Event('ended'))
    })

    const renderPlaying = async (tracks) => {
      const { container } = render(<MemoryRouter><BottomPlayer /></MemoryRouter>)
      await act(async () => { player().playTrack(tracks[0], tracks, 0) })
      await vi.waitFor(() => expect(player().isPlaying).toBe(true))
      return container.querySelector('audio')
    }

    beforeEach(() => {
      counted = []
      held = {}
      play.mockImplementation(async function start() {
        if (!this.getAttribute('src')) return
        this.dispatchEvent(new Event('play'))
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
      act(() => { player().togglePlay() })
      act(() => { audio.dispatchEvent(new Event('pause')) })
      await act(async () => { player().togglePlay() })
      await vi.waitFor(() => expect(player().isPlaying).toBe(true))

      expect(counted).toEqual([song._id])
      await vi.waitFor(() => expect(player().currentTrack.playCount).toBe(33))
    })

    it('does not count a song again when it goes on with a new link', async () => {
      const audio = await renderPlaying([song])
      load.mockClear()

      await failAt(audio, 95)

      await vi.waitFor(() => expect(player().isPlaying).toBe(true))
      expect(load).toHaveBeenCalledTimes(1)
      expect(counted).toEqual([song._id])
    })

    it('does not count a song that may not be played', async () => {
      apiClient.defaults.adapter = async (config) => {
        if (config.url.includes('/can-stream/')) throw new Error('Daily limit reached')
        counted.push(config.url)
        return { data: {}, status: 200, headers: {}, config }
      }
      render(<MemoryRouter><BottomPlayer /></MemoryRouter>)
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
  })

  it('shows nothing before a song is chosen', () => {
    render(<MemoryRouter><BottomPlayer /></MemoryRouter>)

    expect(screen.queryByRole('button')).toBeNull()
  })
})
