import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PageBoundary from './PageBoundary'

function Broken() {
  throw new Error('Failed to fetch dynamically imported module')
}

describe('PageBoundary', () => {
  // React writes every caught error to the console, too.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const app = (path, page) => <><PageBoundary key={path}>{page}</PageBoundary><p>The music goes on</p></>

  it('shows the page as long as nothing is wrong', () => {
    render(app('/home', <p>Home page</p>))

    expect(screen.getByText('Home page')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('loses only the page, says what to do and reports the error', () => {
    render(app('/library', <Broken />))

    expect(screen.getByRole('alert')).toHaveTextContent('This page did not open')
    expect(screen.getByText('The music goes on')).toBeInTheDocument()
    expect(console.error).toHaveBeenCalledWith('[Page]', expect.objectContaining({ message: 'Failed to fetch dynamically imported module' }))
  })

  it('loads the app again with its button', () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    render(app('/library', <Broken />))

    fireEvent.click(screen.getByRole('button', { name: 'Load again' }))

    expect(reload).toHaveBeenCalledOnce()
  })

  it('starts the next page without the error', () => {
    const { rerender } = render(app('/library', <Broken />))

    rerender(app('/home', <p>Home page</p>))

    expect(screen.getByText('Home page')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
