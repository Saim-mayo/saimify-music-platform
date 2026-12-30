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

  it('shows nothing before a song is chosen', () => {
    render(<MemoryRouter><BottomPlayer /></MemoryRouter>)

    expect(screen.queryByRole('button')).toBeNull()
  })
})
