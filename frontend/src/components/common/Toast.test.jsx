import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Sheet } from '@/components/ui'
import { dispatchErrorToast, showToast } from '@/utils/toast'
import Toast from './Toast'

describe('Toast', () => {
  const Address = () => <output>{useLocation().pathname}</output>
  const send = (toast) => act(() => showToast(toast))
  const wait = (seconds) => act(() => vi.advanceTimersByTime(seconds * 1000))

  beforeEach(() => {
    vi.useFakeTimers()
    render(<MemoryRouter initialEntries={['/home']}><Toast /><Address /></MemoryRouter>)
  })

  afterEach(() => vi.useRealTimers())

  // A screen reader only reads what changes in a place that is there already.
  it('stands in a place that was there before the message', () => {
    const [place] = screen.getAllByRole('status')
    expect(place).toBeEmptyDOMElement()

    send({ message: 'Added to queue.', tone: 'success' })

    expect(place).toHaveTextContent('Added to queue.')
  })

  it('goes by itself', () => {
    send({ message: 'Added to queue.', tone: 'success' })

    wait(3)
    expect(screen.getByText('Added to queue.')).toBeInTheDocument()
    wait(1)
    expect(screen.queryByText('Added to queue.')).toBeNull()
  })

  it('leaves more time to read an error', () => {
    send({ message: 'Unable to update your like right now.', tone: 'error' })

    wait(6)
    expect(screen.getByText('Unable to update your like right now.')).toBeInTheDocument()
    wait(2)
    expect(screen.queryByText('Unable to update your like right now.')).toBeNull()
  })

  it('starts its time again when the same message comes twice', () => {
    send({ message: 'Added to queue.' })
    wait(3)
    send({ message: 'Added to queue.' })

    wait(3)
    expect(screen.getAllByText('Added to queue.')).toHaveLength(1)
    wait(1)
    expect(screen.queryByText('Added to queue.')).toBeNull()
  })

  it('makes room for a newer message', () => {
    send({ message: 'First' })
    wait(3)
    send({ message: 'Second' })
    wait(3)

    expect(screen.queryByText('First')).toBeNull()
    expect(screen.getByText('Second')).toBeInTheDocument()
  })

  it('goes at once with its cross', () => {
    send({ message: 'Added to queue.' })

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))

    expect(screen.queryByText('Added to queue.')).toBeNull()
  })

  it('waits for the answer when it has a button, and the button opens the page', () => {
    act(() => dispatchErrorToast({ response: { status: 403, data: { message: 'Daily limit reached' } } }))

    wait(600)
    expect(screen.getByText('Daily limit reached')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }))
    expect(screen.queryByText('Daily limit reached')).toBeNull()
    expect(screen.getByText('/billing')).toBeInTheDocument()
  })

  it('does not appear without a text', () => {
    send({ message: '' })

    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Toast with an open sheet', () => {
  const send = (toast) => act(() => showToast(toast))

  const Page = () => {
    const [isOpen, setIsOpen] = useState(true)
    return (
      <>
        <Toast />
        {isOpen ? <Sheet title="Queue" onClose={() => setIsOpen(false)}>{(leave) => <button type="button" onClick={leave}>Done</button>}</Sheet> : null}
      </>
    )
  }

  // Everything behind an open sheet is out of reach, and its message would lie under the glass.
  it('stands in the sheet, in a place that a screen reader knows already', () => {
    render(<MemoryRouter><Page /></MemoryRouter>)
    const place = within(screen.getByRole('dialog')).getByRole('status')
    expect(place).toBeEmptyDOMElement()

    send({ message: 'Download started.', tone: 'success' })

    expect(place).toHaveTextContent('Download started.')
    fireEvent.click(within(place).getByRole('button', { name: 'Dismiss notification' }))
    expect(place).toBeEmptyDOMElement()
  })

  it('goes on in the page when the sheet closes', async () => {
    render(<MemoryRouter><Page /></MemoryRouter>)
    send({ message: 'Daily limit reached', tone: 'error', actionLabel: 'Upgrade', action: { type: 'navigate', to: '/billing' } })

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Daily limit reached'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeInTheDocument()
  })
})
