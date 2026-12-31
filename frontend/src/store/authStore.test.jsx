import { act, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { setSessionActive } from '@/api/client'
import Player from '@/components/player/Player'
import { useAuthStore, usePlayerStore, useSubscriptionStore } from '@/store'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

describe('the login', () => {
  const { adapter } = apiClient.defaults
  const auth = () => useAuthStore.getState()
  const player = () => usePlayerStore.getState()
  const song = { _id: '688219d7e7af17ff2a2ee951', title: 'Song 1' }
  let answers

  // answers: a function for each address. A number is the status of an error.
  beforeEach(() => {
    answers = { '/users/me': () => ({ user: { _id: 'demo', isDemo: true } }) }
    apiClient.defaults.adapter = async (config) => {
      const data = await answers[config.url]?.()
      if (typeof data === 'number') throw new AxiosError('failed', 'ERR', config, null, { status: data, data: {} })
      return { data: data || {}, status: 200, headers: {}, config }
    }
    for (const name of ['play', 'pause', 'load']) vi.spyOn(HTMLMediaElement.prototype, name).mockResolvedValue()
    setSessionActive(true)
    useAuthStore.setState({ user: { _id: 'demo', isDemo: true }, isAuthenticated: true, initialized: true, loading: false })
  })

  afterEach(async () => {
    await act(async () => { await auth().logout() })
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  const startSong = async () => {
    render(<MemoryRouter><Player /></MemoryRouter>)
    await act(async () => { player().playTrack(song, [song]) })
    expect(player()).toMatchObject({ currentTrack: { title: 'Song 1' }, isStageOpen: true })
  }

  it('stays the same when it is renewed: the song goes on', async () => {
    await startSong()

    await act(async () => { await auth().refreshAccessToken() })

    expect(auth().user._id).toBe('demo')
    expect(player().currentTrack.title).toBe('Song 1')
  })

  it.each([
    ['another user signs in without a log out, for example after the demo', async () => {
      answers['/users/me'] = () => ({ user: { _id: 'sam' } })
      await auth().login({ email: 'sam@example.com', password: 'secret' })
    }],
    ['the login has run out', async () => {
      answers['/auth/refresh-token'] = () => 401
      await auth().refreshAccessToken().catch(() => {})
    }],
  ])('takes the music of the user along when %s', async (name, change) => {
    await startSong()
    useSubscriptionStore.setState({ history: [{ amount: 999 }] })

    await act(change)

    expect(auth().user?._id).not.toBe('demo')
    expect(player()).toMatchObject({ currentTrack: null, queue: [], isStageOpen: false, isPlaying: false })
    expect(useSubscriptionStore.getState().history).toEqual([])
  })

  it('keeps the visitor of the demo, and the music, after a wrong password', async () => {
    await startSong()
    answers['/auth/login'] = () => 401

    await act(async () => { await expect(auth().login({ email: 'sam@example.com', password: 'wrong' })).rejects.toThrow() })

    expect(auth()).toMatchObject({ user: { _id: 'demo' }, isAuthenticated: true, loading: false })
    expect(player()).toMatchObject({ currentTrack: { title: 'Song 1' }, isStageOpen: true })
  })

  it('stays logged out when the answer to "who am I" comes after the log out', async () => {
    const { promise, resolve } = Promise.withResolvers()
    answers['/users/me'] = () => promise
    const question = auth().fetchMe()

    await auth().logout()
    resolve({ user: { _id: 'demo' } })
    await question

    expect(auth()).toMatchObject({ user: null, isAuthenticated: false, loading: false })
  })
})
