import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { usePlayerStore } from '@/store'
import BottomPlayer from './BottomPlayer'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = { _id: '688219d7e7af17ff2a2ee95d', title: 'First song', streamUrl: '/api/music/stream/688219d7e7af17ff2a2ee95d' }

describe('BottomPlayer', () => {
  const { adapter } = apiClient.defaults
  let play

  beforeEach(() => {
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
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

  it('shows nothing before a song is chosen', () => {
    render(<MemoryRouter><BottomPlayer /></MemoryRouter>)

    expect(screen.queryByRole('button')).toBeNull()
  })
})
