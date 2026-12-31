import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { LikeButton } from '@/components/song'
import { useAuthStore } from '@/store'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

describe('the likes of the user', () => {
  const { adapter } = apiClient.defaults
  const song = (n) => ({ _id: `song-${n}`, title: `Song ${n}` })
  const liked = () => screen.queryAllByRole('button', { name: 'Remove from library' })
  const notLiked = () => screen.queryAllByRole('button', { name: 'Add to library' })
  const showHearts = (count) => render(Array.from({ length: count }, (_, n) => <LikeButton key={n} song={song(n)} />))
  const login = (id) => act(() => useAuthStore.setState({ user: id && { _id: id } }))
  const tap = (heart) => act(async () => { fireEvent.click(heart) })
  // Long enough for every answer that is on its way.
  const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve) }))
  const asked = (url) => requests.filter((request) => request === url).length

  let answers
  let held
  let requests
  let messages
  const onToast = ({ detail }) => messages.push(detail.message)

  // answers: the data or the status of an error. held: a promise the answer has to wait for.
  beforeEach(() => {
    answers = { '/likes/user': { songs: [] } }
    held = {}
    requests = []
    messages = []
    apiClient.defaults.adapter = async (config) => {
      const answer = answers[config.url]
      requests.push(config.url)
      await held[config.url]
      if (typeof answer === 'number') throw new AxiosError('failed', 'ERR', config, null, { status: answer, data: {} })
      return { data: answer || {}, status: 200, headers: {}, config }
    }
    login('sam')
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    login(null)
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
  })

  it('are asked for once, however many hearts are on the page', async () => {
    answers['/likes/user'] = { songs: [song(3), song(7)] }
    showHearts(20)

    await vi.waitFor(() => expect(liked()).toHaveLength(2))

    expect(asked('/likes/user')).toBe(1)
  })

  it('are asked for again by the next heart when the first request failed', async () => {
    answers['/likes/user'] = 500
    const { unmount } = showHearts(1)
    await settle()
    unmount()

    answers['/likes/user'] = { songs: [song(0)] }
    showHearts(1)

    await vi.waitFor(() => expect(liked()).toHaveLength(1))
  })

  it('show a new like at once, and take it back with a message when the server refuses', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    answers['/likes/like'] = 500
    held['/likes/like'] = promise
    showHearts(2)
    await settle()

    await tap(notLiked()[0])
    expect(liked()).toHaveLength(1)
    expect(messages).toEqual([])

    answer()
    await settle()
    expect(liked()).toHaveLength(0)
    expect(messages).toEqual(['Unable to update your like right now.'])
  })

  // 409: another window was faster.
  it.each([['like', []], ['unlike', [song(0)]]])('count a "%s" that is already there as done', async (action, songs) => {
    answers['/likes/user'] = { songs }
    answers[`/likes/${action}`] = 409
    showHearts(1)
    await settle()

    await tap(screen.getByRole('button'))
    await settle()

    expect(asked(`/likes/${action}`)).toBe(1)
    expect(liked()).toHaveLength(action === 'like' ? 1 : 0)
    expect(messages).toEqual([])
  })

  it('keep a like that was given while the list was still on its way', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    answers['/likes/user'] = { songs: [song(1)] }
    held['/likes/user'] = promise
    showHearts(3)

    await tap(notLiked()[0])
    expect(liked()).toHaveLength(1)
    answer()
    await settle()

    expect(liked()).toHaveLength(2)
  })

  it('reach the server in the order of the taps, also when the first request is slow', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    held['/likes/like'] = promise
    showHearts(1)
    await settle()

    await tap(notLiked()[0])
    await tap(liked()[0])
    await settle()
    expect(requests).not.toContain('/likes/unlike')

    answer()
    await settle()
    expect(requests.slice(-2)).toEqual(['/likes/like', '/likes/unlike'])
    expect(notLiked()).toHaveLength(1)
  })

  it('believe the last tap when an older one fails', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    answers['/likes/like'] = 500
    held['/likes/like'] = promise
    showHearts(1)
    await settle()

    await tap(notLiked()[0])
    await tap(liked()[0])
    answer()
    await settle()

    expect(notLiked()).toHaveLength(1)
    expect(messages).toEqual([])
  })

  it('go back to what the server has when two quick taps both fail', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    Object.assign(answers, { '/likes/user': { songs: [song(0)] }, '/likes/unlike': 500, '/likes/like': 500 })
    held['/likes/unlike'] = promise
    showHearts(1)
    await vi.waitFor(() => expect(liked()).toHaveLength(1))

    await tap(liked()[0])
    await tap(notLiked()[0])
    answer()
    await settle()

    expect(liked()).toHaveLength(1)
    expect(messages).toHaveLength(1)
  })

  describe('belong to one user', () => {
    it('so the next one starts empty and gets the own ones', async () => {
      answers['/likes/user'] = { songs: [song(0)] }
      const { unmount } = showHearts(2)
      await vi.waitFor(() => expect(liked()).toHaveLength(1))
      unmount()

      login('zoe')
      answers['/likes/user'] = { songs: [song(0), song(1)] }
      showHearts(2)
      expect(liked()).toHaveLength(0)

      await vi.waitFor(() => expect(liked()).toHaveLength(2))
      expect(asked('/likes/user')).toBe(2)
    })

    it('so an answer that comes after the logout is thrown away', async () => {
      const { promise, resolve: answer } = Promise.withResolvers()
      answers['/likes/user'] = { songs: [song(0)] }
      held['/likes/user'] = promise
      showHearts(1)

      login('zoe')
      answer()
      await settle()

      expect(liked()).toHaveLength(0)
    })
  })
})
