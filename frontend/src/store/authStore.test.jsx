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
  const UNREAD = '/notifications/unread-count'
  const RENEW = '/auth/refresh-token'
  const SIGNAL = 'saimify-refresh-token-signal'
  let answers, asked, messages

  const hear = ({ detail }) => messages.push(detail.message)
  const askForNews = () => act(async () => { await apiClient.get(UNREAD).catch(() => {}) })
  const noConnection = () => { throw new AxiosError('Network Error', 'ERR_NETWORK') }
  const renewedBefore = (minutes) => localStorage.setItem(SIGNAL, JSON.stringify({ ok: true, at: Date.now() - minutes * 60_000 }))

  // answers: a function for each address. A number is the status of an error.
  beforeEach(() => {
    answers = { '/users/me': () => ({ user: { _id: 'demo', isDemo: true } }) }
    asked = []
    messages = []
    localStorage.clear()
    window.addEventListener('toast', hear)
    apiClient.defaults.adapter = async (config) => {
      asked.push(config.url)
      const data = await answers[config.url]?.()
      if (typeof data === 'number') throw new AxiosError('failed', 'ERR', config, null, { status: data, data: {} })
      return { data: data || {}, status: 200, headers: {}, config }
    }
    for (const name of ['play', 'pause', 'load']) vi.spyOn(HTMLMediaElement.prototype, name).mockResolvedValue()
    setSessionActive(true)
    useAuthStore.setState({ user: { _id: 'demo', isDemo: true }, isAuthenticated: true, initialized: true, loading: false })
  })

  afterEach(async () => {
    window.removeEventListener('toast', hear)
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

  it.each([
    ['another tab logged out', 401, { _id: 'sam' }, 'Your login has ended. Please log in again.'],
    ['the demo account is gone', 401, { _id: 'demo', isDemo: true }, 'Your demo has ended. You can start a new one.'],
    ['the server does not trust it any more', 403, { _id: 'sam' }, 'Your login has ended. Please log in again.'],
  ])('ends in the app as soon as the server refuses it: %s', async (name, status, user, message) => {
    useAuthStore.setState({ user })
    await startSong()
    answers[UNREAD] = () => 401
    answers[RENEW] = () => status

    // Many parts of a page ask at the same time.
    await Promise.all([askForNews(), askForNews(), askForNews()])

    expect(auth()).toMatchObject({ user: null, isAuthenticated: false })
    expect(player()).toMatchObject({ currentTrack: null, isStageOpen: false })
    expect(messages).toEqual([message])
    // The other tabs learn why, and nobody asks the server again.
    expect(JSON.parse(localStorage.getItem(SIGNAL))).toMatchObject({ ok: false, status })
    await askForNews()
    expect(asked.filter((url) => url === RENEW)).toHaveLength(1)
  })

  it('says nothing to a visitor who was not logged in', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
    answers['/users/me'] = () => 401
    answers[RENEW] = () => 401

    await act(async () => { await auth().fetchMe() })

    expect(auth()).toMatchObject({ user: null, serverError: false })
    expect(messages).toEqual([])
  })

  it.each([['does not answer', noConnection], ['has a problem', () => 500]])('goes on when the server %s', async (name, answer) => {
    answers[UNREAD] = () => 401
    answers[RENEW] = answer

    await askForNews()

    expect(auth()).toMatchObject({ user: { _id: 'demo' }, isAuthenticated: true })
    expect(messages).toEqual([])
  })

  it.each([
    ['ends here as well when another tab hears that it is over', { ok: false, status: 401 }, false],
    ['goes on when another tab only had a bad connection', { ok: false }, true],
  ])('%s', async (name, signal, goesOn) => {
    localStorage.setItem('saimify-refresh-token', 'another tab renews it now')
    answers[UNREAD] = () => 401
    const question = askForNews()
    await new Promise((resolve) => { setTimeout(resolve, 50) })

    localStorage.setItem(SIGNAL, JSON.stringify({ ...signal, at: Date.now() }))
    await question

    expect(asked).toEqual([UNREAD])
    expect(auth().isAuthenticated).toBe(goesOn)
  })

  it('can be renewed although a tab was closed in the middle of it', async () => {
    localStorage.setItem('saimify-refresh-token', `${Date.now() - 60_000}-0.5`)
    renewedBefore(16)

    await askForNews()

    expect(asked).toEqual([RENEW, UNREAD])
  })

  it('is renewed before the first question after a long sleep, so nothing fails', async () => {
    renewedBefore(16)

    await Promise.all([askForNews(), askForNews()])
    expect(asked).toEqual([RENEW, UNREAD, UNREAD])

    await askForNews()
    expect(asked).toEqual([RENEW, UNREAD, UNREAD, UNREAD])
  })

  it('is not renewed earlier, and not right after a new one', async () => {
    renewedBefore(10)
    await askForNews()
    expect(asked).toEqual([UNREAD])

    renewedBefore(60)
    await act(async () => { await auth().startDemo() })
    expect(asked).not.toContain(RENEW)
  })

  it('asks the question anyway when it cannot be renewed because of the connection', async () => {
    renewedBefore(16)
    answers[RENEW] = noConnection

    await askForNews()

    expect(asked).toEqual([RENEW, UNREAD])
    expect(auth().isAuthenticated).toBe(true)
  })

  it('does not ask a question that can only fail', async () => {
    renewedBefore(16)
    answers[RENEW] = () => 401

    await askForNews()

    expect(asked).toEqual([RENEW])
    expect(auth().isAuthenticated).toBe(false)
  })
})
