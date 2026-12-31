import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { useAuthStore, usePlayerStore, useSubscriptionStore, useThemeStore } from '@/store'
import Profile from './Profile'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const NOW = new Date(2026, 11, 31, 15, 0)
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

const sam = { _id: 'user-1', username: 'sam', email: 'sam@example.com', provider: 'local', role: 'user', bio: '', avatar: '', artistVerification: { status: 'none' } }
const pro = { plan: 'pro', status: 'active', stripeSubscriptionId: 'sub_1', expiresAt: '2027-01-30T12:00:00.000Z' }

// The newest first, as the server sends them.
const ages = [5 * MINUTE, 3 * HOUR, 20 * HOUR, 72 * HOUR, 96 * HOUR, 120 * HOUR, 400 * 24 * HOUR]
const plays = (count) => ages.slice(0, count).map((age, n) => ({
  _id: `play-${n + 1}`,
  playedAt: new Date(NOW - age).toISOString(),
  song: { _id: `song-${n + 1}`, title: `Song ${n + 1}`, artistName: 'Singer', source: 'youtube', youtubeId: `video-${n + 1}` },
}))

describe('Profile', () => {
  const { adapter } = apiClient.defaults
  const { playTrack } = usePlayerStore.getState()
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push([detail.message, detail.tone])
  const Address = () => <output>{useLocation().pathname}</output>

  const server = async (config) => {
    const name = `${config.method.toUpperCase()} ${config.url}`
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
    if (config.method !== 'get') requests.push([name, body])
    const { status = 200, ...data } = await answers[name] || {}
    const response = { data, status, headers: {}, config }
    if (status >= 400) throw new AxiosError('failed', 'ERR', config, null, response)
    return response
  }

  const show = async (user = {}, more = {}) => {
    const known = { ...sam, ...user }
    answers = { 'GET /users/me': { user: known }, 'GET /music/history': { history: [] }, ...more }
    useAuthStore.setState({ user: known })
    render(<MemoryRouter><Profile /><Address /></MemoryRouter>)
    await act(async () => {})
  }

  const button = (name) => screen.queryByRole('button', { name })
  const link = (name) => screen.queryByRole('link', { name })
  const sheet = (name) => screen.queryByRole('dialog', { name })
  const press = (name) => act(async () => { fireEvent.click(button(name)) })
  const write = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const rows = () => within(screen.getByRole('region', { name: 'Recently played' })).queryAllByRole('listitem')

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    requests = []
    messages = []
    apiClient.defaults.adapter = server
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    act(() => {
      useAuthStore.setState({ user: null, features: null, isAuthenticated: false })
      useSubscriptionStore.setState({ subscription: null, features: null, error: '' })
      usePlayerStore.setState({ playTrack })
    })
    vi.useRealTimers()
  })

  it('shows who it is and the plan', async () => {
    await show({ bio: 'Old songs only' }, { 'GET /payment/subscription/status': { subscription: pro } })

    expect(screen.getByRole('heading', { name: 'sam' })).toBeInTheDocument()
    expect(screen.getByText('sam@example.com')).toBeInTheDocument()
    expect(screen.getByText(/^Listener · Pro plan · Renews .*2027$/)).toBeInTheDocument()
    expect(screen.getByText('Old songs only')).toBeInTheDocument()
  })

  it.each([
    ['a payment that is late', { ...pro, status: 'past_due' }, /^Listener · Pro plan · past due · Renews .*2027$/],
    ['a plan that ends', { ...pro, cancelAtPeriodEnd: true }, /^Listener · Pro plan · Ends .*2027$/],
    ['the free plan', { plan: 'free', status: 'free', expiresAt: null }, 'Listener · Free plan'],
    ['no subscription', null, 'Listener · Free plan'],
  ])('tells about %s', async (name, subscription, text) => {
    await show({}, { 'GET /payment/subscription/status': { subscription } })

    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('leads a visitor of the demo to everything, and shows no address', async () => {
    await show({ isDemo: true, email: 'demo-1234@example.com', role: 'artist', artistVerification: { status: 'approved' } })

    expect(screen.getByText('Demo account')).toBeInTheDocument()
    expect(screen.queryByText(/demo-1234/)).toBeNull()
    expect(link(/^Artist Studio/)).toHaveAttribute('href', '/artist')
    expect(link(/^Admin/)).toHaveAttribute('href', '/admin')
    expect(button(/^Log out/)).toHaveTextContent('Ends this demo, nobody can open it again')
  })

  it('shows the first letters when the picture does not load', async () => {
    await show({ username: 'sam_ali', avatar: 'https://example.com/gone.png' })

    fireEvent.error(button('Change your picture').querySelector('img'))

    expect(button('Change your picture')).toHaveTextContent('SA')
  })

  describe('the name and the bio', () => {
    it('are saved together, and the page shows them at once', async () => {
      await show({ bio: 'Old songs' })
      await press(/^Edit profile/)
      expect(screen.getByLabelText('Username')).toHaveValue('sam')
      expect(screen.getByLabelText('Bio')).toHaveValue('Old songs')

      write('Username', ' sami ')
      write('Bio', 'New songs ')
      answers['GET /users/me'] = { user: { ...sam, username: 'sami', bio: 'New songs' } }
      await press('Save')

      expect(requests).toEqual([['PATCH /users/me', { username: 'sami', bio: 'New songs' }]])
      expect(sheet('Edit profile')).toBeNull()
      expect(screen.getByRole('heading', { name: 'sami' })).toBeInTheDocument()
      expect(messages).toEqual([['Profile saved.', 'success']])
    })

    it.each([
      ['a name of somebody else', { status: 409, message: 'Username already taken' }, 'Username already taken'],
      ['a wrong field', { status: 400, message: 'Validation error', errors: [{ path: 'bio', msg: 'Bio is too long' }] }, 'Bio is too long'],
      ['everything, because it is broken', { status: 500, message: 'Internal Server Error' }, 'Your profile was not saved. Try again.'],
    ])('stay in the form when the server refuses %s', async (name, answer, text) => {
      await show({}, { 'PATCH /users/me': answer })
      await press(/^Edit profile/)
      write('Username', 'sami')
      await press('Save')

      expect(within(sheet('Edit profile')).getByRole('alert')).toHaveTextContent(text)
      expect(screen.getByLabelText('Username')).toHaveValue('sami')
      expect(button('Save')).toBeEnabled()
      expect(messages).toEqual([])
    })

    it('are sent once: the button waits for the answer', async () => {
      let answer
      await show({}, { 'PATCH /users/me': new Promise((resolve) => { answer = resolve }) })
      await press(/^Edit profile/)
      await press('Save')

      expect(button('Saving…')).toBeDisabled()

      await act(async () => answer({}))
      expect(sheet('Edit profile')).toBeNull()
    })

    it.each([
      ['it worked', {}, ['Profile saved.', 'success']],
      ['it did not', { status: 409, message: 'Username already taken' }, ['Username already taken', 'error']],
    ])('tell that %s, also when somebody has closed the sheet meanwhile', async (name, result, message) => {
      let answer
      await show({}, { 'PATCH /users/me': new Promise((resolve) => { answer = resolve }) })
      await press(/^Edit profile/)
      await press('Save')
      await press('Close')
      expect(sheet('Edit profile')).toBeNull()

      await act(async () => answer(result))

      expect(messages).toEqual([message])
    })
  })

  describe('the picture', () => {
    const choose = (name) => {
      const file = new File(['picture'], name, { type: 'image/png' })
      return act(async () => { fireEvent.change(screen.getByLabelText('Your picture'), { target: { files: [file] } }) })
    }

    beforeEach(() => {
      URL.createObjectURL = vi.fn(({ name }) => `blob:${name}`)
      URL.revokeObjectURL = vi.fn()
    })

    afterEach(() => {
      delete URL.createObjectURL
      delete URL.revokeObjectURL
    })

    it('opens the files of the phone at a tap', async () => {
      await show()
      const open = vi.spyOn(screen.getByLabelText('Your picture'), 'click')

      await press('Change your picture')

      expect(open).toHaveBeenCalledOnce()
    })

    it('is shown first and sent only after that', async () => {
      await show()
      await choose('face.png')
      expect(screen.getByRole('img', { name: 'Your new picture' })).toHaveAttribute('src', 'blob:face.png')
      expect(requests).toEqual([])

      answers['GET /users/me'] = { user: { ...sam, avatar: 'https://example.com/face.png' } }
      await press('Save picture')

      const [[name, form]] = requests
      expect(name).toBe('POST /users/me/avatar')
      expect([...form.keys()]).toEqual(['avatar'])
      expect(form.get('avatar').name).toBe('face.png')
      expect(sheet('New picture')).toBeNull()
      expect(button('Change your picture').querySelector('img')).toHaveAttribute('src', 'https://example.com/face.png')
      expect(messages).toEqual([['Your new picture is saved.', 'success']])
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:face.png')
    })

    it('can be another one when the server does not take it', async () => {
      await show({}, { 'POST /users/me/avatar': { status: 400, message: 'Invalid file type.' } })
      await choose('text.png')
      await press('Save picture')
      expect(within(sheet('New picture')).getByRole('alert')).toHaveTextContent('Invalid file type.')

      await choose('face.png')

      expect(screen.queryByRole('alert')).toBeNull()
      expect(screen.getByRole('img', { name: 'Your new picture' })).toHaveAttribute('src', 'blob:face.png')
      expect(button('Save picture')).toBeEnabled()
    })
  })

  describe('a password', () => {
    it('can be set only by somebody who came with Google', async () => {
      await show()

      expect(button(/^Set a password/)).toBeNull()
    })

    it('is sent when it was written twice the same', async () => {
      await show({ provider: 'google' })
      await press(/^Set a password/)

      write('Password', 'secret-123')
      write('Confirm password', 'secret-124')
      await press('Set password')
      expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.')
      expect(requests).toEqual([])

      write('Confirm password', 'secret-123')
      await press('Set password')
      expect(requests).toEqual([['PATCH /users/set-password', { password: 'secret-123' }]])
      expect(sheet('Set a password')).toBeNull()
      expect(messages).toEqual([['Password saved. You can log in with it now.', 'success']])
    })

    it('says what the server does not like', async () => {
      await show({ provider: 'google' }, { 'PATCH /users/set-password': { status: 400, message: 'Password already exists' } })
      await press(/^Set a password/)
      write('Password', 'secret-123')
      write('Confirm password', 'secret-123')
      await press('Set password')

      expect(screen.getByRole('alert')).toHaveTextContent('Password already exists')
    })
  })

  describe('artist access', () => {
    it.each([
      ['none', 'Upload your own music'],
      ['rejected', 'Your last request was declined'],
    ])('can be asked for: %s', async (status, note) => {
      await show({ artistVerification: { status } })
      expect(button(/^Artist access/)).toHaveTextContent(note)
      await press(/^Artist access/)
      answers['GET /users/me'] = { user: { ...sam, artistVerification: { status: 'pending' } } }
      await press('Send request')

      expect(requests).toEqual([['POST /users/artist/request', undefined]])
      expect(messages).toEqual([['Request sent. The answer comes as a notification.', 'success']])
      expect(screen.getByText('Your request waits for an answer')).toBeInTheDocument()
      expect(button(/^Artist access/)).toBeNull()
    })

    it('says why the server refuses a request', async () => {
      await show({}, { 'POST /users/artist/request': { status: 403, message: 'This is not possible in the demo.' } })
      await press(/^Artist access/)
      await press('Send request')

      expect(within(sheet('Artist access')).getByRole('alert')).toHaveTextContent('This is not possible in the demo.')
    })

    it('leads an artist to the studio', async () => {
      await show({ role: 'artist', artistVerification: { status: 'approved' } })

      expect(screen.getByText('Approved artist · Free plan')).toBeInTheDocument()
      expect(link(/^Artist Studio/)).toHaveAttribute('href', '/artist')
      expect(screen.queryByText('Artist access')).toBeNull()
      expect(link(/^Admin/)).toBeNull()
    })

    it('is nothing for an admin, who has the way to the admin pages here', async () => {
      await show({ role: 'admin' })

      expect(screen.getByText('Admin · Free plan')).toBeInTheDocument()
      expect(screen.queryByText(/^Artist/)).toBeNull()
      expect(link(/^Admin/)).toHaveAttribute('href', '/admin')
    })
  })

  it('changes between dark and light', async () => {
    const { theme } = useThemeStore.getState()
    await show()

    await press('Light theme')
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')

    await press('Dark theme')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(useThemeStore.getState().theme).toBe(theme)
  })

  describe('log out', () => {
    it('is sent once and leads to the welcome page', async () => {
      let answer
      await show({}, { 'POST /auth/logout': new Promise((resolve) => { answer = resolve }) })
      await press('Log out')
      expect(button('Logging out…')).toBeDisabled()

      await act(async () => answer({}))

      expect(requests).toEqual([['POST /auth/logout', undefined]])
      expect(useAuthStore.getState().user).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent('/welcome')
      expect(messages).toEqual([])
    })

    it('works without the server too, and says that it did not hear it', async () => {
      await show({}, { 'POST /auth/logout': { status: 500, message: '' } })
      await press('Log out')

      expect(useAuthStore.getState().user).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent('/welcome')
      expect(messages).toEqual([['The server did not answer. Log in and out again to be safe.', 'error']])
    })
  })

  describe('the last songs', () => {
    it('say when they were played', async () => {
      await show({}, { 'GET /music/history': { history: plays(7) } })
      await press('Show all')

      const day = (age) => new Date(NOW - age).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: age > 365 * 24 * HOUR ? 'numeric' : undefined })
      expect(rows().map((row) => row.querySelector('time').textContent)).toEqual(['5 min ago', '3 h ago', 'Yesterday', ...ages.slice(3).map(day)])
      expect(rows()[0]).toHaveTextContent('Singer')
      expect(within(rows()[0]).getByRole('img', { name: 'YouTube' })).toBeInTheDocument()
    })

    it('are five, and all of them after one tap', async () => {
      await show({}, { 'GET /music/history': { history: plays(7) } })
      expect(rows()).toHaveLength(5)

      await press('Show all')
      expect(rows()).toHaveLength(7)

      await press('Show less')
      expect(rows()).toHaveLength(5)
    })

    it('need no button when there are not more', async () => {
      await show({}, { 'GET /music/history': { history: plays(5) } })

      expect(rows()).toHaveLength(5)
      expect(button('Show all')).toBeNull()
    })

    it('play at one tap, with the other ones after them', async () => {
      const play = vi.fn()
      usePlayerStore.setState({ playTrack: play })
      const history = plays(7)
      await show({}, { 'GET /music/history': { history } })

      await press('Play Song 2 by Singer')

      expect(play).toHaveBeenCalledExactlyOnceWith(history[1].song, history.map(({ song }) => song), 1, { label: 'Recently played', type: 'history' })
    })

    it('are none yet: the page shows the way to the first one', async () => {
      await show()

      expect(screen.getByRole('heading', { name: 'No songs yet' })).toBeInTheDocument()
      expect(link('Find a song')).toHaveAttribute('href', '/search')
    })

    it('do not take the page with them when they do not load, and come with Retry', async () => {
      await show({}, { 'GET /music/history': { status: 500, message: 'Internal Server Error' } })
      expect(screen.getByText('Your last songs did not load.')).toBeInTheDocument()
      expect(screen.queryByText('No songs yet')).toBeNull()
      expect(button(/^Edit profile/)).toBeInTheDocument()

      answers['GET /music/history'] = { history: plays(2) }
      await press('Retry')

      expect(rows()).toHaveLength(2)
      expect(screen.queryByText('Your last songs did not load.')).toBeNull()
    })

    it('are waited for without an empty message', async () => {
      await show({}, { 'GET /music/history': new Promise(() => {}) })

      expect(screen.getByRole('status', { name: 'Loading songs' })).toBeInTheDocument()
      expect(screen.queryByText('No songs yet')).toBeNull()
      expect(screen.getByText('sam@example.com')).toBeInTheDocument()
    })
  })
})
