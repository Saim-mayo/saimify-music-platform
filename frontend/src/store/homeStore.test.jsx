import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import useHomeData from '@/features/home/useHomeData'
import { useAuthStore, useHomeStore } from '@/store'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const HISTORY = '/music/history'
const ALBUMS = '/music/all-albums'
const TRENDING = '/music/trending'
const POPULAR = '/music/all-songs'

describe('the lists of Home', () => {
  const { adapter } = apiClient.defaults
  const item = (title) => ({ _id: title, title })
  const titles = (list) => list.map((entry) => entry.title)
  const login = (id) => act(() => useAuthStore.setState({ user: id && { _id: id } }))
  // Long enough for every answer that is on its way.
  const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve) }))

  let answers
  let isHere
  // The server says nothing until the returned function is called.
  const holdServer = () => {
    const { promise, resolve } = Promise.withResolvers()
    isHere = promise
    return resolve
  }

  // Somebody opens Home. Its lists are read with home().
  const visit = () => {
    const { result, unmount } = renderHook(() => useHomeData())
    return { home: () => result.current, leave: unmount }
  }

  // answers: the data, or the status of an error.
  beforeEach(() => {
    isHere = null
    answers = {
      [HISTORY]: { history: [{ song: item('Heard') }] },
      [ALBUMS]: { albums: [item('Album')] },
      [TRENDING]: { songs: [item('Hot')] },
      [POPULAR]: { songs: [item('Popular')] },
    }
    apiClient.defaults.adapter = async (config) => {
      const answer = answers[config.url]
      await isHere
      if (typeof answer === 'number') throw new AxiosError('Network Error', 'ERR', config, null, { status: answer, data: {} })
      return { data: answer, status: 200, headers: {}, config }
    }
    login('sam')
  })

  afterEach(() => {
    login(null)
    useHomeStore.setState(useHomeStore.getInitialState(), true)
    apiClient.defaults.adapter = adapter
  })

  it('come from the server at the first visit', async () => {
    const { home } = visit()
    expect(home().isLoading).toBe(true)

    await settle()

    expect(home().isLoading).toBe(false)
    expect([home().history, home().albums, home().trending, home().popular].map(titles)).toEqual([['Heard'], ['Album'], ['Hot'], ['Popular']])
    expect(home().errors).toEqual({})
  })

  it('are there at once at the second visit, and the news come a moment later', async () => {
    const first = visit()
    await settle()
    first.leave()

    const answer = holdServer()
    answers[TRENDING] = { songs: [item('New')] }
    const { home } = visit()
    expect(titles(home().trending)).toEqual(['Hot'])
    expect(titles(home().popular)).toEqual(['Popular'])

    answer()
    await settle()
    expect(titles(home().trending)).toEqual(['New'])
  })

  it('stay when the news do not come, and nobody hears of the problem', async () => {
    const { home } = visit()
    await settle()

    answers = { [HISTORY]: 500, [ALBUMS]: 500, [TRENDING]: 500, [POPULAR]: 500 }
    await act(() => home().reload())

    expect([home().history, home().albums, home().trending, home().popular].map(titles)).toEqual([['Heard'], ['Album'], ['Hot'], ['Popular']])
    expect(home().errors).toEqual({})
    expect(home().isLoading).toBe(false)
  })

  it('say what did not load at the first visit, and forget it after a good try', async () => {
    answers[ALBUMS] = 500
    const { home } = visit()
    await settle()
    expect(home().errors).toEqual({ albums: 'Unable to load albums right now.' })
    expect(titles(home().trending)).toEqual(['Hot'])

    answers[ALBUMS] = { albums: [item('Album')] }
    await act(() => home().reload())

    expect(home().errors).toEqual({})
    expect(titles(home().albums)).toEqual(['Album'])
  })

  // Without them Home is complete.
  it('need no popular songs: there is no error text for them', async () => {
    answers[POPULAR] = 500
    const { home } = visit()
    await settle()

    expect(home().popular).toEqual([])
    expect(home().errors).toEqual({})
  })

  it('show a song in the history as soon as it was played', async () => {
    const { home } = visit()
    await settle()

    answers[HISTORY] = { history: [{ song: item('Just now') }, { song: item('Heard') }] }
    act(() => { window.dispatchEvent(new CustomEvent('history:refresh')) })
    await settle()

    expect(titles(home().history)).toEqual(['Just now', 'Heard'])
  })

  describe('belong to one user', () => {
    it('so the next one starts empty', async () => {
      const { home } = visit()
      await settle()

      login('zoe')

      expect([home().history, home().albums, home().trending, home().popular]).toEqual([[], [], [], []])
      expect(home().isLoading).toBe(true)
    })

    it('so an answer for the one before is thrown away', async () => {
      const answer = holdServer()
      const { home } = visit()
      act(() => { window.dispatchEvent(new CustomEvent('history:refresh')) })

      login('zoe')
      answer()
      await settle()

      expect([home().history, home().albums, home().trending, home().popular]).toEqual([[], [], [], []])
    })
  })
})
