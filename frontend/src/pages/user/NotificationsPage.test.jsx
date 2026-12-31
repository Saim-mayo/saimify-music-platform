import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import NotificationsPage from './NotificationsPage'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

// Thursday, in the afternoon.
const NOW = new Date(2026, 11, 31, 15, 30)
const minutesAgo = (minutes) => new Date(NOW - minutes * 60000)

const notice = (n, more) => ({ _id: `notice-${n}`, recipientId: 'sam', isGlobal: false, title: `Title ${n}`, message: `Message ${n}`, createdAt: minutesAgo(5).toISOString(), read: false, ...more })

describe('NotificationsPage', () => {
  const { adapter } = apiClient.defaults
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push(detail.message)

  // Long enough for every answer that is on its way.
  const settle = () => act(() => new Promise((resolve) => { setTimeout(resolve) }))
  const show = async () => {
    render(<NotificationsPage />)
    await settle()
  }
  const give = (items, unread = items.filter(({ read }) => !read).length) => {
    answers['get /notifications'] = { items, page: 1, totalPages: 1 }
    answers['get /notifications/unread-count'] = { count: unread }
  }

  const button = (name) => screen.queryByRole('button', { name })
  const press = async (name) => {
    fireEvent.click(button(name))
    await settle()
  }
  const titles = () => [...document.querySelectorAll('.notice strong')].map((title) => title.textContent)
  const isNew = (name) => within(button(name)).queryByRole('img', { name: 'New' }) !== null
  const sent = (request) => requests.filter((name) => name === request)

  // answers: the data, an error with its status and message, or a function that gives one of them.
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    answers = {}
    requests = []
    messages = []
    apiClient.defaults.adapter = async (config) => {
      const request = `${config.method} ${config.url}`
      requests.push(request)
      const answer = answers[request]
      const data = (typeof answer === 'function' ? await answer(config) : answer) || {}
      if (data.status) throw new AxiosError('failed', 'ERR', config, null, { status: data.status, data })
      return { data, status: 200, headers: {}, config }
    }
    useAuthStore.setState({ user: { _id: 'sam' } })
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    vi.useRealTimers()
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    act(() => {
      useNotificationStore.setState(useNotificationStore.getInitialState(), true)
      useAuthStore.setState({ user: null })
    })
  })

  it.each([
    ['Just now', minutesAgo(0)],
    ['Just now', minutesAgo(-3)], // the clock of the phone is late
    ['1 min ago', minutesAgo(1)],
    ['59 min ago', minutesAgo(59)],
    ['1 h ago', minutesAgo(60)],
    ['15 h ago', new Date(2026, 11, 31, 0, 1)],
    ['Yesterday', new Date(2026, 11, 30, 23, 59)],
    ['Yesterday', new Date(2026, 11, 30, 0, 0)],
    ['29 Dec', new Date(2026, 11, 29, 23, 59)],
    ['1 Jan', new Date(2026, 0, 1, 12, 0)],
    ['31 Dec 2025', new Date(2025, 11, 31, 15, 30)],
  ])('says %s for %s', async (words, date) => {
    give([notice(1, { createdAt: date.toISOString() })])
    await show()

    expect(screen.getByText(words)).toHaveAttribute('dateTime', date.toISOString())
  })

  it('shows what is new, and how much of it there is', async () => {
    // More are on the next pages, so the number comes from the server.
    give([notice(1), notice(2, { read: true })], 7)
    await show()

    expect(isNew(/Title 1/)).toBe(true)
    expect(isNew(/Title 2/)).toBe(false)
    expect(screen.getByText('7 new')).toBeInTheDocument()
  })

  it('opens a message with one tap: the exact time is there, and it is read', async () => {
    give([notice(1), notice(2)])
    await show()

    await press(/Title 1/)

    expect(button(/Title 1/)).toHaveAttribute('aria-expanded', 'true')
    expect(button(/Title 1/)).toHaveTextContent('31 Dec 2026, 15:25')
    expect(button(/Title 2/)).toHaveAttribute('aria-expanded', 'false')
    expect(sent('patch /notifications/notice-1/read')).toHaveLength(1)
    expect(isNew(/Title 1/)).toBe(false)
    expect(isNew(/Title 2/)).toBe(true)
    expect(screen.getByText('1 new')).toBeInTheDocument()

    await press(/Title 1/)

    expect(button(/Title 1/)).toHaveAttribute('aria-expanded', 'false')
    expect(button(/Title 1/)).not.toHaveTextContent('31 Dec 2026')
    expect(sent('patch /notifications/notice-1/read')).toHaveLength(1)
  })

  it('counts a message once, also when it is tapped again before the server has answered', async () => {
    const { promise, resolve: answer } = Promise.withResolvers()
    answers['patch /notifications/notice-1/read'] = () => promise
    give([notice(1), notice(2), notice(3)])
    await show()

    await press(/Title 1/)
    expect(isNew(/Title 1/)).toBe(false) // it does not wait for the server
    await press(/Title 1/)
    await press(/Title 1/)
    answer({})
    await settle()

    expect(sent('patch /notifications/notice-1/read')).toHaveLength(1)
    expect(screen.getByText('2 new')).toBeInTheDocument()
  })

  it('stays new, with a message, when the server refuses', async () => {
    answers['patch /notifications/notice-1/read'] = { status: 500, message: 'The database is not there' }
    give([notice(1)])
    await show()

    await press(/Title 1/)

    expect(messages).toEqual(['The database is not there'])
    expect(isNew(/Title 1/)).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('marks all as read with one button, which is only there when something is new', async () => {
    give([notice(1), notice(2)])
    await show()

    await press('Mark all as read')

    expect(sent('patch /notifications/read-all')).toHaveLength(1)
    expect(isNew(/Title 1/) || isNew(/Title 2/)).toBe(false)
    expect(screen.getByText('All read')).toBeInTheDocument()
    expect(button('Mark all as read')).toBeNull()
  })

  it('says so when the server does not mark all of them, and lets the user try again', async () => {
    answers['patch /notifications/read-all'] = () => { throw new AxiosError('Network Error', 'ERR_NETWORK') }
    give([notice(1)])
    await show()

    await press('Mark all as read')

    expect(messages).toEqual(['Unable to mark notifications as read.'])
    expect(isNew(/Title 1/)).toBe(true)
    expect(button('Mark all as read')).toBeEnabled()
  })

  describe('older messages', () => {
    let answerPage2

    beforeEach(() => {
      const { promise, resolve } = Promise.withResolvers()
      answerPage2 = async (answer) => {
        resolve(answer)
        await settle()
      }
      give([notice(1), notice(2)])
      answers['get /notifications'] = ({ params: { page } }) => (page === 1 ? { items: [notice(1), notice(2)], page: 1, totalPages: 2 } : promise)
    })

    it('come under the others, which stay where they are', async () => {
      await show()

      await press('Load more')
      expect(button('Loading…')).toBeDisabled()
      expect(titles()).toEqual(['Title 1', 'Title 2'])

      await answerPage2({ items: [notice(3), notice(4)], page: 2, totalPages: 2 })
      expect(titles()).toEqual(['Title 1', 'Title 2', 'Title 3', 'Title 4'])
      expect(button('Load more')).toBeNull()
    })

    it('are there once, also when a new message has moved them one page on', async () => {
      await show()

      await press('Load more')
      await answerPage2({ items: [notice(2), notice(3)], page: 2, totalPages: 2 })

      expect(titles()).toEqual(['Title 1', 'Title 2', 'Title 3'])
    })

    it('can be asked for again after an error, which is said where the user is', async () => {
      await show()

      await press('Load more')
      await answerPage2({ status: 500, message: 'The database is not there' })

      expect(messages).toEqual(['The database is not there'])
      expect(screen.queryByRole('alert')).toBeNull() // that would be far above, at the top of the page
      expect(titles()).toEqual(['Title 1', 'Title 2'])
      expect(button('Load more')).toBeEnabled()
    })
  })

  it('waits with empty places, and never says that there is nothing before it knows', async () => {
    answers['get /notifications'] = () => new Promise(() => {})
    await show()

    expect(screen.getByRole('status', { name: 'Loading notifications' })).toBeInTheDocument()
    expect(screen.queryByText('You have no notifications yet.')).toBeNull()
  })

  it('says in one sentence that there is nothing', async () => {
    give([])
    await show()

    expect(screen.getByText('You have no notifications yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says why the list did not come, and Retry asks again', async () => {
    answers['get /notifications'] = { status: 500, message: 'The database is not there' }
    await show()
    expect(screen.getByRole('alert')).toHaveTextContent('The database is not there')
    expect(screen.queryByText('You have no notifications yet.')).toBeNull()

    give([notice(1)])
    await press('Retry')

    expect(screen.queryByRole('alert')).toBeNull()
    expect(titles()).toEqual(['Title 1'])
  })

  it('shows the list of the last visit at once, but never the one of another user', async () => {
    const old = [notice(1), notice(2, { recipientId: 'another' }), notice(3, { recipientId: null, isGlobal: true })]
    useNotificationStore.setState({ items: old })
    answers['get /notifications'] = () => new Promise(() => {})
    await show()

    expect(titles()).toEqual(['Title 1', 'Title 3'])
    expect(screen.queryByRole('status', { name: 'Loading notifications' })).toBeNull()
  })
})
