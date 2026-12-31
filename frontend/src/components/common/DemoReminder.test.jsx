import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/store'
import { hasDemo } from '@/store/demoMemory'
import DemoReminder from './DemoReminder'

const visitor = {
  _id: 'demo1',
  isDemo: true,
  createdAt: new Date(2026, 11, 24, 21).toISOString(),
  demoEndsAt: new Date(2026, 11, 31, 21).toISOString(),
}

describe('DemoReminder', () => {
  const reminder = () => screen.queryByRole('dialog')
  const goTo = (day, hour = 9) => vi.setSystemTime(new Date(2026, 11, day, hour))
  const look = async (user = visitor) => {
    useAuthStore.setState({ user, isAuthenticated: true })
    const page = render(<MemoryRouter><DemoReminder /></MemoryRouter>)
    await act(async () => {})
    return page
  }
  const close = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Keep listening' })) })

  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    act(() => useAuthStore.setState({ user: null, isAuthenticated: false }))
  })

  it('is quiet on the day when the demo starts, also after a reload', async () => {
    goTo(24, 21)
    const { unmount } = await look()
    unmount()
    goTo(24, 23)
    await look()

    expect(reminder()).toBeNull()
  })

  it.each([
    [25, 'Your demo ends in 6 days'],
    [30, 'Your demo ends tomorrow'],
    [31, 'Your demo ends today'],
  ])('says on 2026-12-%i: %s', async (day, title) => {
    goTo(day)
    await look()

    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create a free account' })).toHaveAttribute('href', '/register')
  })

  it('opens by itself, so no button in it looks chosen already', async () => {
    goTo(25)
    await look()

    expect(screen.getByRole('heading', { name: 'Your demo ends in 6 days' })).toHaveFocus()
  })

  it('comes once a day, and again on the next one', async () => {
    goTo(25)
    const first = await look()
    await close()
    expect(reminder()).toBeNull()
    first.unmount()

    goTo(25, 18)
    const second = await look()
    expect(reminder()).toBeNull()
    second.unmount()

    goTo(26)
    await look()
    expect(reminder()).toHaveAccessibleName('Your demo ends in 5 days')
  })

  it('also comes when the app was open over night', async () => {
    goTo(25)
    await look()
    await close()

    goTo(26, 7)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

    expect(reminder()).toHaveAccessibleName('Your demo ends in 5 days')
  })

  it('waits while nobody looks', async () => {
    goTo(25)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await look()
    expect(reminder()).toBeNull()

    hidden.mockReturnValue(false)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(reminder()).toBeInTheDocument()
  })

  it('is only for the demo', async () => {
    goTo(27)
    await look({ ...visitor, isDemo: false })

    expect(reminder()).toBeNull()
  })

  it('comes for another demo on the same day too', async () => {
    goTo(26)
    await look()
    await close()

    await act(async () => useAuthStore.setState({ user: { ...visitor, _id: 'demo2' } }))

    expect(reminder()).toBeInTheDocument()
  })

  it('comes in a browser that stores nothing, but not at every look', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    goTo(27)
    await look()
    await close()

    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

    expect(reminder()).toBeNull()
  })

  it('remembers the demo until somebody logs out', () => {
    expect(hasDemo()).toBe(false)

    useAuthStore.setState({ user: visitor })
    expect(hasDemo()).toBe(true)

    useAuthStore.setState({ user: null })
    expect(hasDemo()).toBe(false)
  })
})
