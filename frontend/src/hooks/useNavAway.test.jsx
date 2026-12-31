import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useNavAway from './useNavAway'

const SCREEN = 800

describe('useNavAway', () => {
  const isAway = () => document.documentElement.hasAttribute('data-nav-away')
  const scrollTo = (place) => {
    window.scrollY = place
    fireEvent.scroll(window)
  }
  // Like a finger: it goes down on the glass, moves, and the page follows.
  const drag = (...places) => {
    fireEvent.pointerDown(document.body)
    fireEvent.touchMove(document.body)
    places.forEach(scrollTo)
  }
  const open = (length, path = '/home') => {
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(length)
    return renderHook(useNavAway, { initialProps: path })
  }

  beforeEach(() => {
    vi.stubGlobal('scrollY', 0)
    vi.stubGlobal('innerHeight', SCREEN)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('leaves when somebody scrolls down, and a small move up brings it back', () => {
    open(3000)
    drag(6, 12)
    expect(isAway()).toBe(true)

    drag(400, 800, 788)
    expect(isAway()).toBe(false)
  })

  it('leaves for the wheel of a mouse, too', () => {
    open(3000)
    fireEvent.wheel(document.body)
    scrollTo(100)

    expect(isAway()).toBe(true)
  })

  it('stays where it is while a finger only rests', () => {
    open(3000)
    drag(5, 11, 3, 9)
    expect(isAway()).toBe(false)

    drag(300, 295, 303, 292)
    expect(isAway()).toBe(true)
  })

  it('is there again at the end of the page', () => {
    open(3000)
    drag(500, 1000)
    expect(isAway()).toBe(true)

    drag(2140, 2200)
    expect(isAway()).toBe(false)
  })

  it('does not move on a page that ends soon', () => {
    open(SCREEN + 200)
    drag(20, 40, 100, 200)

    expect(isAway()).toBe(false)
  })

  it('does not care when the page moves by itself, like after a tap on a song', () => {
    open(3000)
    drag(300, 280)
    fireEvent.pointerDown(document.body)
    scrollTo(700)

    expect(isAway()).toBe(false)
  })

  it('is not fooled when an iPhone swings back from above the top', () => {
    open(3000)
    drag(-80, -40, 0)

    expect(isAway()).toBe(false)
  })

  it('is there on another page, also when Back returns to an old place', () => {
    const { rerender } = open(3000)
    drag(500, 900)
    expect(isAway()).toBe(true)

    rerender('/search')
    expect(isAway()).toBe(false)

    scrollTo(1400)
    expect(isAway()).toBe(false)
  })

  it('leaves nothing behind when the app is closed', () => {
    const { unmount } = open(3000)
    drag(500)
    unmount()
    expect(isAway()).toBe(false)

    drag(700, 900)
    expect(isAway()).toBe(false)
  })
})
