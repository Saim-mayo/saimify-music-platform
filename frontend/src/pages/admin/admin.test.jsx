import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { runtime } from '@/config/runtime'
import { useAuthStore } from '@/store'
import AdminRoutes from '.'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const admin = { _id: 'admin-1', username: 'saba', role: 'admin' }
const demo = { _id: 'demo-1', username: 'demo_1', role: 'artist', isDemo: true }
const DEMO_TEXT = 'Demo: this is only on your screen, nothing is saved.'

const users = [
  { _id: 'user-1', username: 'zoya', email: 'zoya@example.com', role: 'user', isBanned: false, subscription: { plan: 'pro', status: 'active', stripeSubscriptionId: 'sub_1' } },
  { _id: 'user-2', username: 'omar', email: 'omar@example.com', role: 'user', isBanned: true, subscription: { plan: 'free', status: 'free' } },
]
const songs = [{ _id: 'song-1', title: 'Raat', artist: { username: 'nadia' } }, { _id: 'song-2', title: 'Din', artist: { username: 'nadia' } }]
const pages = (totalItems, currentPage = 1, totalPages = 1) => ({ pagination: { totalItems, currentPage, totalPages } })

describe('Admin pages', () => {
  const { adapter } = apiClient.defaults
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push([detail.message, detail.tone])

  const server = async (config) => {
    const name = `${config.method.toUpperCase()} ${config.url}`
    requests.push([name, config.params])
    const answer = answers[name]
    const { status = 200, ...data } = await (typeof answer === 'function' ? answer(config.params) : answer) || {}
    const response = { data, status, headers: {}, config }
    if (status >= 400) throw new AxiosError('failed', 'ERR', config, null, response)
    return response
  }

  const show = async (page, user, more) => {
    answers = { ...more }
    useAuthStore.setState({ user })
    render(<MemoryRouter initialEntries={[`/admin/${page}`]}><Routes><Route path="/admin/*" element={<AdminRoutes />} /></Routes></MemoryRouter>)
    await act(async () => {})
  }

  const row = (text) => screen.queryByText(text)?.closest('tr, li')
  const press = (name, place = document.body) => act(async () => { fireEvent.click(within(place).getByRole('button', { name })) })
  const sheet = () => screen.queryByRole('dialog')
  const changes = () => requests.map(([name]) => name).filter((name) => !name.startsWith('GET'))
  const asked = (url) => requests.filter(([name]) => name === `GET ${url}`).map(([, params]) => params)
  const search = async (text) => {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
    await act(async () => { await vi.advanceTimersByTimeAsync(runtime.searchDebounceMs) })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    requests = []
    messages = []
    apiClient.defaults.adapter = server
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    act(() => useAuthStore.setState({ user: null }))
    vi.useRealTimers()
  })

  it('say in the demo that the people are invented', async () => {
    await show('dashboard', demo, {})
    expect(screen.getByText(/the people here are invented/)).toBeInTheDocument()
  })

  it('say nothing about a demo to an admin', async () => {
    await show('dashboard', admin, {})
    expect(screen.queryByText(/invented/)).toBeNull()
  })

  describe('an account', () => {
    const list = { 'GET /admin/users': { users, ...pages(2) } }

    it.each([
      ['zoya', 'Ban', 'PATCH /admin/users/user-1/ban', 'Banned', 'Unban'],
      ['omar', 'Unban', 'PATCH /admin/users/user-2/unban', 'Active', 'Ban'],
    ])('of %s: "%s" is sent, and the row shows it', async (name, button, request, status, next) => {
      await show('users', admin, list)

      await press(button, row(name))

      expect(changes()).toEqual([request])
      expect(within(row(name)).getByText(status)).toBeInTheDocument()
      expect(within(row(name)).getByRole('button', { name: next })).toBeInTheDocument()
      expect(messages).toEqual([])
    })

    it('stays as it is when the server refuses, and the admin reads why', async () => {
      await show('users', admin, { ...list, 'PATCH /admin/users/user-1/ban': { status: 409, message: 'User is already banned' } })

      await press('Ban', row('zoya'))

      expect(within(row('zoya')).getByText('Active')).toBeInTheDocument()
      expect(messages).toEqual([['User is already banned', 'error']])
    })

    it('has one subscription to cancel, not two', async () => {
      await show('users', admin, list)
      expect(within(row('omar')).getByRole('button', { name: 'Cancel subscription' })).toBeDisabled()

      await press('Cancel subscription', row('zoya'))

      expect(changes()).toEqual(['PATCH /admin/users/user-1/subscription/cancel'])
      expect(within(row('zoya')).getByText('pro / canceled')).toBeInTheDocument()
      expect(within(row('zoya')).getByRole('button', { name: 'Cancel subscription' })).toBeDisabled()
    })

    it('of the demo changes on the screen only', async () => {
      await show('users', demo, list)

      await press('Ban', row('zoya'))
      await press('Cancel subscription', row('zoya'))

      expect(changes()).toEqual([])
      expect(within(row('zoya')).getByText('Banned')).toBeInTheDocument()
      expect(within(row('zoya')).getByText('pro / canceled')).toBeInTheDocument()
      expect(messages).toEqual([[DEMO_TEXT, 'info'], [DEMO_TEXT, 'info']])
    })
  })

  describe('a request of an artist', () => {
    const waiting = (...names) => ({ artists: names.map((username) => ({ _id: `id-${username}`, username })), ...pages(names.length) })

    it('is answered, and the list comes again', async () => {
      await show('artists', admin, { 'GET /admin/artists/pending': waiting('ali', 'mina') })
      answers['GET /admin/artists/pending'] = waiting('mina')

      await press('Approve', row('ali'))

      expect(changes()).toEqual(['PATCH /admin/artists/id-ali/approve'])
      expect(row('ali')).toBeUndefined()
      expect(screen.getByText('1 requests')).toBeInTheDocument()
    })

    it('is sent once after two quick taps', async () => {
      const saved = Promise.withResolvers()
      await show('artists', admin, { 'GET /admin/artists/pending': waiting('ali'), 'PATCH /admin/artists/id-ali/approve': saved.promise })

      await press('Approve', row('ali'))
      await press('Approve', row('ali'))
      await act(async () => saved.resolve({}))

      expect(changes()).toEqual(['PATCH /admin/artists/id-ali/approve'])
    })

    describe('on one of two pages', () => {
      const list = 'GET /admin/artists/pending'
      const twoPages = (first, second) => ({ page }) => ({ ...waiting(...(page === 1 ? first : second)), ...pages(first.length + second.length, page, second.length ? 2 : 1) })

      it('is saved while the admin is on the next page already', async () => {
        const saved = Promise.withResolvers()
        await show('artists', admin, { [list]: twoPages(['ali', 'mina'], ['zain']), 'PATCH /admin/artists/id-ali/approve': saved.promise })

        await press('Approve', row('ali'))
        await press('Next')
        await act(async () => saved.resolve({}))

        expect(screen.getByText('Page 2 / 2')).toBeInTheDocument()
        expect(row('zain')).toBeInTheDocument()
        expect(row('mina')).toBeUndefined()
      })

      it('takes the page with it when it was the only one there', async () => {
        await show('artists', admin, { [list]: twoPages(['ali', 'mina'], ['zain']) })
        await press('Next')
        answers[list] = twoPages(['ali', 'mina'], [])

        await press('Approve', row('zain'))

        expect(screen.getByText('Page 1 / 1')).toBeInTheDocument()
        expect(row('ali')).toBeInTheDocument()
        expect(row('zain')).toBeUndefined()
      })
    })

    it('stays when the server refuses', async () => {
      await show('artists', admin, { 'GET /admin/artists/pending': waiting('ali'), 'PATCH /admin/artists/id-ali/reject': { status: 500 } })

      await press('Reject', row('ali'))

      expect(row('ali')).toBeInTheDocument()
      expect(messages).toEqual([['Unable to save your answer right now.', 'error']])
    })

    it('goes from the screen in the demo, and nothing is sent', async () => {
      await show('artists', demo, { 'GET /admin/artists/pending': waiting('ali', 'mina') })

      await press('Reject', row('ali'))

      expect(changes()).toEqual([])
      expect(row('ali')).toBeUndefined()
      expect(row('mina')).toBeInTheDocument()
      expect(screen.getByText('1 requests')).toBeInTheDocument()
      expect(messages).toEqual([[DEMO_TEXT, 'info']])
    })
  })

  describe('a song', () => {
    const list = { 'GET /admin/songs': { songs, ...pages(2) } }
    const remove = async (title) => {
      await press('Delete', row(title))
      await press('Delete', sheet())
    }

    it('is deleted after a question, and the list comes again', async () => {
      await show('songs', admin, list)
      answers['GET /admin/songs'] = { songs: [songs[1]], ...pages(1) }

      await remove('Raat')

      expect(changes()).toEqual(['DELETE /music/song-1'])
      expect(row('Raat')).toBeUndefined()
      expect(screen.getByText('1 songs')).toBeInTheDocument()
    })

    it('stays when the server refuses, and the question says why', async () => {
      await show('songs', admin, { ...list, 'DELETE /music/song-1': { status: 403, message: 'Not allowed' } })

      await remove('Raat')

      expect(within(sheet()).getByRole('alert')).toHaveTextContent('Not allowed')
      expect(screen.getByText('2 songs')).toBeInTheDocument()
    })

    it('goes from the screen in the demo, and nothing is sent', async () => {
      await show('songs', demo, list)

      await remove('Raat')

      expect(changes()).toEqual([])
      expect(screen.getByText('1 songs')).toBeInTheDocument()
      expect(row('Din')).toBeInTheDocument()
      expect(messages).toEqual([[DEMO_TEXT, 'info']])
    })
  })

  describe('a search', () => {
    const many = { 'GET /admin/songs': { songs, ...pages(60, 1, 3) } }

    it('waits until the typing stops, and starts at the first page', async () => {
      await show('songs', admin, many)
      await press('Next')
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ra' } })
      await search('raat')

      expect(asked('/admin/songs')).toEqual([
        { page: 1, limit: 20, search: '' },
        { page: 2, limit: 20, search: '' },
        { page: 1, limit: 20, search: 'raat' },
      ])
      expect(screen.getByText('Page 1 / 3')).toBeInTheDocument()
    })

    it('is not overwritten by a slow answer to an older one', async () => {
      let answerLate
      await show('songs', admin, {
        'GET /admin/songs': ({ search: text }) => {
          if (text === 'r') return new Promise((resolve) => { answerLate = () => resolve({ songs: [songs[1]], ...pages(7) }) })
          return { songs: [songs[0]], ...pages(1) }
        },
      })
      await search('r')
      await search('raat')
      await act(async () => { answerLate() })

      expect(row('Raat')).toBeInTheDocument()
      expect(row('Din')).toBeUndefined()
      expect(screen.getByText('1 songs')).toBeInTheDocument()
    })
  })

  describe('the payments', () => {
    it('show who paid how much', async () => {
      const payment = { _id: 'pay-1', user: { username: 'zoya' }, plan: 'pro', billingInterval: 'monthly', amount: 999, currency: 'usd', status: 'paid', createdAt: '2026-12-30T10:00:00.000Z' }
      await show('payments', admin, { 'GET /admin/payments': { payments: [payment, { ...payment, _id: 'pay-2', user: null }], ...pages(2) } })

      expect(row('zoya')).toHaveTextContent(/Pro, monthly.*9[.,]99.*paid/)
      expect(row('Unknown user')).toBeInTheDocument()
      expect(screen.getByText('2 payments')).toBeInTheDocument()
    })
  })

  it.each([
    ['payments', 'Unable to load the payments.', 'No payments yet.'],
    ['subscriptions', 'Unable to load the plans.', 'There are no plans yet.'],
    ['users', 'Unable to load the users.', 'No accounts found.'],
    ['dashboard', 'Unable to load the last actions.', 'No admin has changed anything yet.'],
  ])('say that the %s did not come, not that there are none', async (page, problem, nothing) => {
    const broken = { status: 500 }
    await show(page, admin, { 'GET /admin/payments': broken, 'GET /payment/plans': broken, 'GET /admin/users': broken, 'GET /admin/audit-log': broken })

    expect(screen.getByRole('alert')).toHaveTextContent(problem)
    expect(screen.queryByText(nothing)).toBeNull()
  })
})
