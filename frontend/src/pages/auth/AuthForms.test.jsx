import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { useAuthStore } from '@/store'
import Login from './Login'
import Register from './Register'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const { adapter } = apiClient.defaults
let answers
let requests

const server = async (config) => {
  const name = `${config.method.toUpperCase()} ${config.url}`
  if (config.method === 'post') requests.push([name, JSON.parse(config.data)])
  const { status = 200, ...data } = answers[name] || {}
  const response = { data, status, headers: {}, config }
  if (status >= 400) throw new AxiosError('failed', 'ERR', config, null, response)
  return response
}

const show = (pathname) => render(
  <MemoryRouter initialEntries={[{ pathname, state: { from: { pathname: '/library' } } }]}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/library" element={<h1>Library</h1>} />
    </Routes>
  </MemoryRouter>
)

const field = (name) => screen.getByLabelText(name)
const fill = (values) => Object.entries(values).forEach(([name, value]) => fireEvent.change(field(name), { target: { value } }))
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

beforeEach(() => {
  answers = {}
  requests = []
  apiClient.defaults.adapter = server
})

afterEach(() => {
  apiClient.defaults.adapter = adapter
  act(() => useAuthStore.setState({ user: null, features: null, isAuthenticated: false }))
})

describe('Log in', () => {
  it('says at every field what is missing, and sends nothing', async () => {
    show('/login')
    await press('Log in')

    expect(field('Email or username')).toHaveAccessibleDescription('Enter your email or username.')
    expect(field('Password')).toHaveAccessibleDescription('Enter your password.')
    expect(requests).toEqual([])
  })

  it('keeps what was typed when the server says no', async () => {
    answers['POST /auth/login'] = { status: 401, message: 'Invalid credentials' }
    show('/login')
    fill({ 'Email or username': 'nadia', Password: 'wrong-One-1' })
    await press('Log in')

    expect(requests).toEqual([['POST /auth/login', { username: 'nadia', password: 'wrong-One-1' }]])
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid credentials')
    expect(field('Password')).toHaveValue('wrong-One-1')
  })

  it('sends a new link when the address is not confirmed yet', async () => {
    answers['POST /auth/login'] = { status: 403, message: 'Please verify your email before logging in' }
    show('/login')
    fill({ 'Email or username': 'nadia@example.com', Password: 'long-Enough-1' })
    await press('Log in')
    await press('Resend verification email')

    expect(requests).toEqual([
      ['POST /auth/login', { email: 'nadia@example.com', password: 'long-Enough-1' }],
      ['POST /auth/resend-verification', { email: 'nadia@example.com' }],
    ])
    expect(screen.getByRole('status')).toHaveTextContent('a new verification link has been sent')
  })

  it.each([
    ['a visitor of the demo to the music', { _id: 'demo-1', isDemo: true }, '/home'],
    ['everybody else to the first page', null, '/welcome'],
  ])('leads %s with "Back"', (name, user, address) => {
    useAuthStore.setState({ user })
    show('/login')

    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', address)
  })

  it('goes back to the page that asked for the login', async () => {
    answers['GET /users/me'] = { user: { _id: 'user-1', username: 'nadia' } }
    show('/login')
    fill({ 'Email or username': 'nadia', Password: 'long-Enough-1' })
    await press('Log in')

    expect(screen.getByRole('heading', { name: 'Library' })).toBeInTheDocument()
  })
})

describe('Create account', () => {
  const account = { Name: 'Nadia Khan', Username: 'nadia', Email: 'nadia@example.com', Password: 'long-Enough-1' }

  it('sends the account, and shows the way to the login instead of an empty form', async () => {
    answers['POST /auth/register'] = { message: 'Account created. Please check your email.' }
    show('/register')
    fill({ ...account, 'Confirm password': 'long-Enough-1' })
    await press('Register')

    expect(requests).toEqual([['POST /auth/register', { name: 'Nadia Khan', username: 'nadia', email: 'nadia@example.com', password: 'long-Enough-1' }]])
    expect(screen.getByRole('status')).toHaveTextContent('Account created. Please check your email.')
    expect(screen.getByRole('link', { name: 'Go to login' })).toHaveAttribute('href', '/login')
    expect(screen.queryByLabelText('Email')).toBeNull()
  })

  it('sends nothing when the two passwords are different', async () => {
    show('/register')
    fill({ ...account, 'Confirm password': 'long-Enough-2' })
    await press('Register')

    expect(field('Confirm password')).toHaveAccessibleDescription('Passwords must match.')
    expect(requests).toEqual([])
  })

  it('keeps what was typed when the server says no', async () => {
    answers['POST /auth/register'] = { status: 409, message: 'User already exists' }
    show('/register')
    fill({ ...account, 'Confirm password': 'long-Enough-1' })
    await press('Register')

    expect(screen.getByRole('alert')).toHaveTextContent('User already exists')
    expect(field('Email')).toHaveValue('nadia@example.com')
  })
})
