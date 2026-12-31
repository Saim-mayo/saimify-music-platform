import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { StrictMode, useRef, useState } from 'react'
import { Link, MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Sheet from './Sheet'

// A button and its sheet, like on every page.
function Opener({ name, isMenu, children }) {
  const [isOpen, setIsOpen] = useState(false)
  const button = useRef(null)

  return (
    <>
      <button type="button" ref={button} onClick={() => setIsOpen(true)}>Open {name}</button>
      {isOpen ? <Sheet title={name} near={isMenu ? button : null} onClose={() => setIsOpen(false)}>{children}</Sheet> : null}
    </>
  )
}

describe('Sheet', () => {
  const sheet = (name = 'Queue') => screen.queryByRole('dialog', { name })
  const show = (children, props) => render(<MemoryRouter initialEntries={['/home']}><Opener name="Queue" {...props}>{children}</Opener></MemoryRouter>)
  const press = (name) => act(async () => {
    const button = screen.getByRole('button', { name })
    button.focus()
    button.click()
  })
  // Escape, and the Back button of Android: the browser asks first with "cancel".
  const pressEscape = (name) => act(async () => { fireEvent(sheet(name), new Event('cancel', { cancelable: true })) })
  // A second Escape right after the first one: the browser does not ask any more.
  const pressEscapeAgain = (name) => act(async () => {
    sheet(name).close()
    await new Promise((resolve) => { setTimeout(resolve) })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete Element.prototype.getAnimations
    delete Element.prototype.setPointerCapture
  })

  it('opens over the page, with its name for a screen reader and the focus inside', async () => {
    show(<p>Three songs</p>)
    expect(screen.queryByText('Three songs')).toBeNull()

    await press('Open Queue')

    expect(sheet()).toHaveAttribute('open')
    expect(sheet()).toHaveTextContent('Three songs')
    expect(within(sheet()).getByRole('heading', { name: 'Queue' })).toBeInTheDocument()
    expect(sheet()).toContainElement(document.activeElement)
  })

  describe('closes', () => {
    it.each([
      ['with Escape', () => pressEscape()],
      ['when the browser closes it without asking', () => pressEscapeAgain()],
      ['with its cross', () => press('Close')],
      ['with a tap on the dark area', () => act(async () => { fireEvent.click(sheet()) })],
      ['with a button inside that got `leave`', () => press('Done')],
      ['when a link inside opens another page', () => act(async () => { screen.getByRole('link', { name: 'Library' }).click() })],
      ['when a link inside shows another part of the page', () => act(async () => { screen.getByRole('link', { name: 'Albums' }).click() })],
    ])('%s', async (way, close) => {
      show((leave) => <><button type="button" onClick={leave}>Done</button><Link to="/library">Library</Link><Link to="/home?show=albums">Albums</Link></>)
      await press('Open Queue')

      await close()
      expect(sheet()).toBeNull()

      // The page knows it too: the same button opens it again.
      await press('Open Queue')
      expect(sheet()).toBeInTheDocument()
    })

    it('and gives the focus back to the button that opened it', async () => {
      show(<p>Three songs</p>)
      await press('Open Queue')

      await press('Close')

      expect(screen.getByRole('button', { name: 'Open Queue' })).toHaveFocus()
    })

    it('after its movement, not in the middle of it', async () => {
      const { promise: finished, resolve: finish } = Promise.withResolvers()
      Element.prototype.getAnimations = () => [{ finished }]
      show(<p>Three songs</p>)
      await press('Open Queue')

      await pressEscape()
      expect(sheet()).toBeInTheDocument()

      await act(async () => { finish() })
      expect(sheet()).toBeNull()
    })
  })

  it('stays open when somebody taps on what it shows', async () => {
    show(<p>Three songs</p>)
    await press('Open Queue')

    await act(async () => { fireEvent.click(screen.getByText('Three songs')) })

    expect(sheet()).toBeInTheDocument()
  })

  it('stays open when the file chooser inside is closed without a file', async () => {
    show(<input type="file" aria-label="Cover" />)
    await press('Open Queue')

    await act(async () => { fireEvent(screen.getByLabelText('Cover'), new Event('cancel', { bubbles: true })) })

    expect(sheet()).toBeInTheDocument()
  })

  it.each([
    ['with Escape', pressEscape],
    ['without asking', pressEscapeAgain],
  ])('stays open when only the sheet above it closes, %s', async (way, close) => {
    show(<Opener name="Song">Add to playlist</Opener>)
    await press('Open Queue')
    await press('Open Song')

    await close('Song')

    expect(sheet('Song')).toBeNull()
    expect(sheet('Queue')).toBeInTheDocument()
  })

  // While we develop, React starts, stops and starts every effect again.
  it('stays open in the strict mode of React', async () => {
    render(<StrictMode><MemoryRouter><Opener name="Queue">Three songs</Opener></MemoryRouter></StrictMode>)

    await press('Open Queue')
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve) }) })

    expect(sheet()).toBeInTheDocument()
    await press('Close')
    expect(sheet()).toBeNull()
  })

  describe('can be pulled down with a finger', () => {
    const HEIGHT = 500
    const START = 300
    const panel = () => sheet().firstElementChild

    // jsdom has no clock for a finger, so every event gets its time here.
    const finger = (type, y, time, { on = screen.getByRole('heading', { name: 'Queue' }), pointerType = 'touch' } = {}) => act(async () => {
      const event = createEvent[type](on, { clientY: y, pointerId: 1, isPrimary: true, pointerType })
      Object.defineProperty(event, 'timeStamp', { value: time })
      fireEvent(on, event)
    })
    const move = async (way, ms, options) => {
      await finger('pointerDown', START, 1000, options)
      await finger('pointerMove', START + way / 2, 1000 + ms / 2, options)
      await finger('pointerMove', START + way, 1000 + ms, options)
    }
    const pull = async (way, ms, options) => {
      await move(way, ms, options)
      await finger('pointerUp', START + way, 1000 + ms, options)
    }

    const open = async () => {
      Element.prototype.setPointerCapture = () => {}
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(HEIGHT)
      show(<button type="button">Shuffle</button>)
      await press('Open Queue')
    }

    it('closes after a long way, also a slow one', async () => {
      await open()
      await pull(HEIGHT * 0.5, 2000)
      expect(sheet()).toBeNull()
    })

    it('closes after a short, fast one', async () => {
      await open()
      await pull(60, 60)
      expect(sheet()).toBeNull()
    })

    it('follows the finger, and comes back after a short, slow way', async () => {
      await open()
      await move(60, 1000)
      expect(panel().style.translate).toBe('0 60px')

      await finger('pointerUp', START + 60, 2000)
      expect(sheet()).toBeInTheDocument()
      expect(panel().style.translate).toBe('')
    })

    it('does not go up', async () => {
      await open()
      await move(-200, 100)
      expect(panel().style.translate).toBe('0 0px')
    })

    it('does not move with a mouse, and not at a place that may scroll', async () => {
      await open()
      await pull(HEIGHT * 0.5, 100, { pointerType: 'mouse' })
      expect(sheet()).toBeInTheDocument()

      await pull(HEIGHT * 0.5, 100, { on: screen.getByRole('button', { name: 'Shuffle' }) })
      expect(sheet()).toBeInTheDocument()
    })
  })

  describe('of a menu', () => {
    const LAPTOP = new DOMRect(0, 0, 1366, 768)
    const openAt = async (buttonBox) => {
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() { return this.tagName === 'DIALOG' ? LAPTOP : buttonBox })
      show(<p>Add to playlist</p>, { isMenu: true })
      await press('Open Queue')
      return sheet().firstElementChild
    }

    it('stands at its button on a laptop, and above it when there is no room below', async () => {
      vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(min-width: 1025px)' }))

      expect(await openAt(new DOMRect(800, 100, 44, 44))).toHaveStyle({ position: 'absolute', left: '444px', top: '148px' })
      await press('Close')
      vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function box() { return this.tagName === 'DIALOG' ? LAPTOP : new DOMRect(800, 700, 44, 44) })
      await press('Open Queue')
      expect(sheet().firstElementChild).toHaveStyle({ position: 'absolute', left: '444px', bottom: '72px' })
    })

    it('comes from below on a phone, like every sheet', async () => {
      expect(await openAt(new DOMRect(300, 100, 44, 44))).not.toHaveAttribute('style')
    })
  })
})
