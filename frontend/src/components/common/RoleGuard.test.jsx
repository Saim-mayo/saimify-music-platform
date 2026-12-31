import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/store'
import RoleGuard from './RoleGuard'

const open = (user, rules) => {
  useAuthStore.setState({ user, loading: false })
  render(<MemoryRouter><RoleGuard {...rules}><p>The secret page</p></RoleGuard></MemoryRouter>)
}

afterEach(() => act(() => useAuthStore.setState({ user: null })))

describe('RoleGuard', () => {
  it.each([
    ['the right role', { role: 'admin' }, { allow: ['admin'] }],
    ['the demo, where it is allowed', { role: 'artist', isDemo: true }, { allow: ['admin'], allowDemo: true }],
  ])('opens the page for %s', (_, user, rules) => {
    open(user, rules)
    expect(screen.getByText('The secret page')).toBeInTheDocument()
  })

  it.each([
    ['a listener on an admin page', { role: 'user' }, { allow: ['admin'], allowDemo: true }, 'Go to Home', '/home'],
    ['the demo where it is not allowed', { role: 'artist', isDemo: true }, { allow: ['admin'] }, 'Go to Home', '/home'],
    ['a banned admin', { role: 'admin', isBanned: true }, { allow: ['admin'] }, 'Go to Home', '/home'],
    ['an artist who still waits', { role: 'artist', artistVerification: { status: 'pending' } }, { requireArtistApproval: true }, 'Open profile', '/profile'],
  ])('keeps the door closed and shows a way out: %s', (_, user, rules, name, href) => {
    open(user, rules)
    expect(screen.queryByText('The secret page')).toBeNull()
    expect(screen.getByRole('heading')).toBeInTheDocument()
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
  })

  it('keeps what was typed when the login is renewed meanwhile, every few minutes', () => {
    const artist = { role: 'artist', artistVerification: { status: 'approved' } }
    useAuthStore.setState({ user: artist, loading: false })
    render(<MemoryRouter><RoleGuard requireArtistApproval><input aria-label="Title" /></RoleGuard></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'My song' } })

    act(() => useAuthStore.setState({ loading: true }))
    act(() => useAuthStore.setState({ user: { ...artist }, loading: false }))

    expect(screen.getByLabelText('Title')).toHaveValue('My song')
  })

  it('waits while nobody knows yet who it is', () => {
    useAuthStore.setState({ user: null, loading: true })
    render(<MemoryRouter><RoleGuard allow={['admin']}><p>The secret page</p></RoleGuard></MemoryRouter>)

    expect(screen.getByText('Loading your access…')).toBeInTheDocument()
  })
})
