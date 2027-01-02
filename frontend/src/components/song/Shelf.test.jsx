import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Shelf } from '.'

describe('a shelf', () => {
  let measure
  const back = () => screen.queryByRole('button', { name: 'Recently played: back' })
  const more = () => screen.queryByRole('button', { name: 'Recently played: more' })
  const track = () => screen.getByText('Pasoori').parentElement

  // jsdom has no layout. The place is 400 px wide.
  const show = (width) => {
    render(<Shelf title="Recently played"><p>Pasoori</p><p>Kesariya</p></Shelf>)
    Object.defineProperties(track(), { clientWidth: { value: 400 }, scrollWidth: { value: width } })
    measure()
  }
  const pushTo = (left) => {
    track().scrollLeft = left
    fireEvent.scroll(track())
  }

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(tell) { this.tell = tell }
      observe(target) { measure = () => act(() => this.tell([{ target }])) }
      disconnect() {}
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('has no keys when all of it is seen', () => {
    show(400)

    expect(more()).toBeNull()
  })

  it('has keys for a mouse when it is longer, and they end with the row', () => {
    show(1000)
    expect(back()).toBeDisabled()
    expect(more()).toBeEnabled()

    pushTo(300)
    expect(back()).toBeEnabled()

    pushTo(600)
    expect(more()).toBeDisabled()
  })

  it('goes on by almost one screen with each press, so the last card is seen again', () => {
    show(1000)
    pushTo(300)
    track().scrollBy = vi.fn()

    fireEvent.click(more())
    expect(track().scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: 320 }))

    fireEvent.click(back())
    expect(track().scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: -320 }))
  })
})
