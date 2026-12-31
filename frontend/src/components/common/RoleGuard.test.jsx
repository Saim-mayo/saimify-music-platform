import { act, render, screen } from '@testing-library/react'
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
  it('opens the page for the right role', () => {
    open({ role: 'admin' }, { allow: ['admin'] })
    expect(screen.getByText('The secret page')).toBeInTheDocument()
  })

  it.each([
    ['a listener on an admin page', { role: 'user' }, { allow: ['admin'] }, 'Go to Home', '/home'],
    ['a banned admin', { role: 'admin', isBanned: true }, { allow: ['admin'] }, 'Go to Home', '/home'],
    ['an artist who still waits', { role: 'artist', artistVerification: { status: 'pending' } }, { requireArtistApproval: true }, 'Open profile', '/profile'],
  ])('keeps the door closed and shows a way out: %s', (_, user, rules, name, href) => {
    open(user, rules)
    expect(screen.queryByText('The secret page')).toBeNull()
    expect(screen.getByRole('heading')).toBeInTheDocument()
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
  })
})
