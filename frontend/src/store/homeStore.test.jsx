import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import useHomeData from '@/features/home/useHomeData'
import { useAuthStore, useHomeStore } from '@/store'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const HISTORY = '/music/history'
const ALBUMS = '/music/all-albums'
const POPULAR = '/music/all-songs youtube'
const OWN = '/music/all-songs upload'

describe('the lists of Home', () => {
  const { adapter } = apiClient.defaults
  const item = (title) => ({ _id: title, title })
  const titles = (list) => list.map((entry) => entry.title)
  const lists = ({ popular, history, own, albums }) => [popular, history, own, albums]
  const login = (id) => act(() => useAuthStore.setState({ user: id && { _id: id } }))
  // Long enough for every answer that is on its way.
  const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve) }))

  let answers
  let isHere
  let held
  // The server says nothing until the returned function is called. names: only to these questions.
  const holdServer = (names = Object.keys(answers)) => {
    const { promise, resolve } = Promise.withResolvers()
    isHere = promise
    held = names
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
    held = []
    answers = {
      [HISTORY]: { history: [{ song: item('Heard') }] },
      [ALBUMS]: { albums: [item('Album')] },
      [POPULAR]: { songs: [item('Popular')] },
      [OWN]: { songs: [item('Own')] },
    }
    apiClient.defaults.adapter = async (config) => {
      const name = [config.url, config.params?.source].filter(Boolean).join(' ')
      const answer = answers[name]
      if (held.includes(name)) await isHere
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
    expect(lists(home()).map(titles)).toEqual([['Popular'], ['Heard'], ['Own'], ['Album']])
    expect(home().errors).toEqual({})
  })

  it('are there at once at the second visit, and the news come a moment later', async () => {
    const first = visit()
    await settle()
    first.leave()

    const answer = holdServer()
    answers[POPULAR] = { songs: [item('New')] }
    const { home } = visit()
    expect(lists(home()).map(titles)).toEqual([['Popular'], ['Heard'], ['Own'], ['Album']])

    answer()
    await settle()
    expect(titles(home().popular)).toEqual(['New'])
  })

  it('stay when the news do not come, and nobody hears of the problem', async () => {
    const { home } = visit()
    await settle()

    answers = { [HISTORY]: 500, [ALBUMS]: 500, [POPULAR]: 500, [OWN]: 500 }
    await act(() => home().reload())

    expect(lists(home()).map(titles)).toEqual([['Popular'], ['Heard'], ['Own'], ['Album']])
    expect(home().errors).toEqual({})
    expect(home().isLoading).toBe(false)
  })

  it('say what did not load at the first visit, and forget it after a good try', async () => {
    answers[POPULAR] = 500
    const { home } = visit()
    await settle()
    expect(home().errors).toEqual({ popular: 'Unable to load songs right now.' })
    expect(titles(home().history)).toEqual(['Heard'])

    answers[POPULAR] = { songs: [item('Popular')] }
    await act(() => home().reload())

    expect(home().errors).toEqual({})
    expect(titles(home().popular)).toEqual(['Popular'])
  })

  it('show what was heard as soon as another try brings it', async () => {
    answers[HISTORY] = 500
    const { home } = visit()
    await settle()
    expect(home().errors).toEqual({ history: 'Unable to load your recent listens.' })

    answers[HISTORY] = { history: [{ song: item('Heard') }] }
    await act(() => home().reload())

    expect(home().errors).toEqual({})
    expect(titles(home().shown.heard)).toEqual(['Heard'])
  })

  // Without them Home is complete.
  it('need no uploads and no albums: there is no error text for them', async () => {
    Object.assign(answers, { [OWN]: 500, [ALBUMS]: 500 })
    const { home } = visit()
    await settle()

    expect(lists(home()).map(titles)).toEqual([['Popular'], ['Heard'], [], []])
    expect(home().errors).toEqual({})
  })

  describe('stay in their places while Home is open', () => {
    const shown = ({ shown: { songs, heard } }) => [titles(songs), titles(heard)]
    // The player says this after every song that has begun, on whatever page.
    const hear = async (title) => {
      answers[HISTORY] = { history: [{ song: item(title) }, ...answers[HISTORY].history] }
      act(() => { window.dispatchEvent(new CustomEvent('history:refresh')) })
      await settle()
    }

    it('so a song that is played now does not move away from under the finger', async () => {
      const first = visit()
      await settle()

      await hear('Just now')

      expect(titles(first.home().history)).toEqual(['Just now', 'Heard'])
      expect(shown(first.home())).toEqual([['Popular'], ['Heard']])
      first.leave()
      expect(shown(visit().home())).toEqual([['Popular'], ['Just now', 'Heard']])
    })

    it('and a song from another page is among the heard ones before Home opens', async () => {
      const first = visit()
      await settle()
      first.leave()

      await hear('In the search')

      expect(shown(visit().home())).toEqual([['Popular'], ['In the search', 'Heard']])
    })

    it('also when the same songs come with other numbers of plays', async () => {
      const first = visit()
      await settle()

      answers[POPULAR] = { songs: [{ ...item('Popular'), playCount: 7 }] }
      await act(() => first.home().reload())

      expect(first.home().popular[0].playCount).toBe(7)
      expect(first.home().shown.songs[0].playCount).toBeUndefined()
      first.leave()
      expect(visit().home().shown.songs[0].playCount).toBe(7)
    })

    it('but new songs are shown at once', async () => {
      const { home } = visit()
      await settle()

      answers[POPULAR] = { songs: [item('New'), item('Popular')] }
      await act(() => home().reload())

      expect(shown(home())).toEqual([['New', 'Popular'], ['Heard']])
    })

    it('and a song that began while the long list was on its way is not lost', async () => {
      const first = visit()
      await settle()
      first.leave()
      const answer = holdServer([POPULAR])
      const second = visit()
      await settle()

      answers[HISTORY] = { history: [{ song: item('Just now') }, { song: item('Heard') }] }
      act(() => { window.dispatchEvent(new CustomEvent('history:refresh')) })
      await settle()
      answer()
      await settle()
      second.leave()

      expect(shown(visit().home())).toEqual([['Popular'], ['Just now', 'Heard']])
    })

    it('and of two songs in a row none is lost when the first answer comes last', async () => {
      const first = visit()
      await settle()
      first.leave()

      const answer = holdServer([HISTORY])
      await hear('One')
      held = []
      await hear('Two')
      answer()
      await settle()

      expect(shown(visit().home())).toEqual([['Popular'], ['Two', 'One', 'Heard']])
    })

    it('and the list of a visit is not replaced by an answer that was asked for before it', async () => {
      const first = visit()
      await settle()
      first.leave()

      const answer = holdServer([HISTORY])
      await hear('One')
      held = []
      answers[HISTORY] = { history: [{ song: item('Two') }, ...answers[HISTORY].history] }
      const second = visit()
      await settle()
      answer()
      await settle()

      expect(titles(second.home().history)).toEqual(['Two', 'One', 'Heard'])
    })

    it('but such an answer is better than none', async () => {
      const answer = holdServer([HISTORY])
      await hear('One')
      held = []
      answers[HISTORY] = 500
      const { home } = visit()
      await settle()
      answer()
      await settle()

      expect(titles(home().history)).toEqual(['One', 'Heard'])
    })

    it('and what was heard is there at the first visit, also without the known songs', async () => {
      answers[POPULAR] = 500
      const { home } = visit()
      await settle()

      expect(shown(home())).toEqual([[], ['Heard']])
    })
  })

  describe('belong to one user', () => {
    it('so the next one starts empty', async () => {
      const { home } = visit()
      await settle()

      login('zoe')

      expect(lists(home())).toEqual([[], [], [], []])
      expect(home().isLoading).toBe(true)
    })

    it('so an answer for the one before is thrown away', async () => {
      const answer = holdServer()
      const { home } = visit()
      act(() => { window.dispatchEvent(new CustomEvent('history:refresh')) })

      login('zoe')
      answer()
      await settle()

      expect(lists(home())).toEqual([[], [], [], []])
    })

    it('and who logs out and in again meanwhile finds all of them', async () => {
      const first = visit()
      await settle()
      first.leave()
      const answer = holdServer([POPULAR])
      const second = visit()
      await settle()
      second.leave()

      login(null)
      login('sam')
      const { home } = visit()
      answer()
      await settle()

      expect(titles(home().shown.songs)).toEqual(['Popular'])
      expect(titles(home().shown.heard)).toEqual(['Heard'])
    })
  })
})
