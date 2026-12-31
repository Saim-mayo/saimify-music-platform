import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { useAuthStore, usePlayerStore } from '@/store'
import { useMiniWindowStore } from '@/store/miniWindowStore'
import MiniWindow from './MiniWindow'
import MiniWindowButton from './MiniWindowButton'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const LONG = 'Tere Ishq Mein (From the Motion Picture Soundtrack) - Slowed, Reverb and Rain on a Window, Extended Version'
const ours = (n, more) => ({ _id: `song-${n}`, title: `Song ${n}`, artistName: 'Ali', streamUrl: `/api/music/stream/song-${n}`, ...more })
const video = { _id: 'video', title: 'A video', artistName: 'Atif', source: 'youtube', streamUrl: 'youtube:abcdefghijk' }

describe('the small window', () => {
  const start = usePlayerStore.getState()
  const { adapter } = apiClient.defaults
  const page = document.documentElement
  let requestWindow
  let opened // every window the browser has opened

  const player = () => usePlayerStore.getState()
  const show = (state) => act(async () => { usePlayerStore.setState(state) })
  const button = () => screen.queryByRole('button', { name: 'Small window' })
  const press = (detail = 1) => act(async () => { fireEvent.click(button(), { detail }) })

  // A frame is a page of its own with a window of its own, like the small window. The rest is what a
  // browser does: close() takes the window away and tells it with "pagehide".
  const openWindow = () => {
    const target = document.body.appendChild(document.createElement('iframe')).contentWindow
    let isClosed = false
    Object.defineProperty(target, 'closed', { get: () => isClosed })
    target.close = () => {
      if (isClosed) return
      isClosed = true
      target.dispatchEvent(new target.Event('pagehide'))
    }
    opened.push(target)
    return target
  }

  const windowsNow = () => opened.filter((target) => !target.closed)
  const small = () => within(windowsNow()[0].document.body)
  const key = (name) => small().getByRole('button', { name })
  const pressKey = (name) => act(async () => { fireEvent.click(key(name)) })

  const renderPlayer = () => render(<><MiniWindowButton /><MiniWindow /></>)
  const renderOpen = async () => {
    const view = renderPlayer()
    await press()
    return view
  }

  beforeEach(() => {
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    opened = []
    requestWindow = vi.fn(async () => openWindow())
    window.documentPictureInPicture = { requestWindow, get window() { return windowsNow()[0] ?? null } }
    page.lang = 'en'
    page.dataset.theme = 'dark'
    usePlayerStore.setState({ ...start, currentTrack: ours(1), queue: [ours(1), ours(2)], isPlaying: true, progress: 30, duration: 200 })
  })

  afterEach(() => {
    act(() => {
      useMiniWindowStore.getState().close()
      useAuthStore.setState({ user: null, isAuthenticated: false })
      usePlayerStore.setState(start, true)
    })
    apiClient.defaults.adapter = adapter
    delete window.documentPictureInPicture
    document.querySelectorAll('iframe, head > *').forEach((node) => node.remove())
    page.removeAttribute('style')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('shows', () => {
    it('the song with its singer, and has the name of the song as its own name', async () => {
      await show({ currentTrack: ours(1, { title: LONG }) })
      await renderOpen()

      expect(small().getByText(LONG)).toHaveAttribute('title', LONG)
      expect(small().getByText('Ali')).toBeInTheDocument()
      expect(opened[0].document.title).toBe(`${LONG} - Ali`)
    })

    it('the next song with its cover, also when the cover before was broken', async () => {
      await show({ currentTrack: ours(1, { coverUrl: 'https://covers/1.webp' }) })
      await renderOpen()
      fireEvent.error(small().getByRole('img'))
      expect(small().queryByRole('img')).toBeNull()

      await show({ currentTrack: ours(2, { coverUrl: 'https://covers/2.webp' }) })

      expect(small().getByRole('img')).toHaveAttribute('src', 'https://covers/2.webp')
      expect(opened[0].document.title).toBe('Song 2 - Ali')
    })
  })

  describe('has keys that work on the player of the page', () => {
    it('previous, play and next', async () => {
      const [togglePlay, skipPrevious, skipNext] = [vi.fn(), vi.fn(), vi.fn()]
      await show({ togglePlay, skipPrevious, skipNext })
      await renderOpen()

      await pressKey('Next track')
      expect(skipNext).toHaveBeenCalledOnce()
      await pressKey('Previous track')
      expect(skipPrevious).toHaveBeenCalledOnce()
      await pressKey('Pause track')
      expect(togglePlay).toHaveBeenCalledOnce()

      await show({ isPlaying: false })
      expect(key('Play track')).toBeInTheDocument()
    })

    it('goes on to the next song of the queue', async () => {
      await renderOpen()

      await pressKey('Next track')

      expect(player().currentTrack.title).toBe('Song 2')
      expect(small().getByText('Song 2')).toBeInTheDocument()
    })

    it('a time line that shows where the song is and moves it', async () => {
      await renderOpen()
      const line = small().getByRole('slider', { name: 'Seek' })
      expect(line).toHaveAttribute('aria-valuetext', '0:30 of 3:20')

      // An arrow key changes the value of the line.
      fireEvent.change(line, { target: { value: '31' } })
      expect(player().progress).toBe(31)

      fireEvent.pointerDown(line)
      fireEvent.change(line, { target: { value: '120' } })
      expect(player().progress).toBe(31)
      fireEvent.pointerUp(line)
      expect(player().progress).toBe(120)
    })

    describe('Space', () => {
      let togglePlay
      const pressSpace = (on, more) => act(async () => { fireEvent.keyDown(on, { key: ' ', ...more }) })

      beforeEach(async () => {
        togglePlay = vi.fn()
        await show({ togglePlay })
        await renderOpen()
      })

      it('plays and pauses, wherever the focus is', async () => {
        await pressSpace(opened[0].document.body)
        expect(togglePlay).toHaveBeenCalledTimes(1)

        await pressSpace(small().getByRole('slider'))
        expect(togglePlay).toHaveBeenCalledTimes(2)
      })

      it('does it once when it is held down', async () => {
        await pressSpace(opened[0].document.body)
        await pressSpace(opened[0].document.body, { repeat: true })

        expect(togglePlay).toHaveBeenCalledTimes(1)
      })

      // The browser makes a click out of it. Together that would be two orders with one press.
      it('is only the press of a key that has the focus', async () => {
        await pressSpace(key('Next track'))

        expect(togglePlay).not.toHaveBeenCalled()
      })

      // A browser gives the focus to a clicked button, except when the page says no at "mousedown".
      it('does not press the key again that was clicked with the mouse', () => {
        expect(fireEvent.mouseDown(key('Next track'))).toBe(false)
        expect(fireEvent.mouseDown(small().getByRole('slider'))).toBe(true)
      })
    })
  })

  describe('looks like the page', () => {
    const small = () => opened[0].document.documentElement
    const addStyle = (text) => { document.head.appendChild(document.createElement('style')).textContent = text }
    const styleOf = (selector) => opened[0].getComputedStyle(opened[0].document.querySelector(selector))

    it('from the first moment on: styles, language, theme and the light of the song', async () => {
      addStyle('.mini { position: fixed }')
      // Word for word: Chrome loses this font when it writes its own rules out again.
      const font = '.mini{font:var(--type-note);font-weight:600}'
      addStyle(font)
      page.style.setProperty('--song-h', 25)
      // What stands in the window when React puts the player into it.
      let first
      const stop = useMiniWindowStore.subscribe(({ target }) => { first ??= target?.document.head.textContent })
      await renderOpen()
      stop()

      expect(first).toContain(font)
      expect(styleOf('.mini').position).toBe('fixed')
      expect(small()).toHaveAttribute('lang', 'en')
      expect(small()).toHaveAttribute('data-theme', 'dark')
      expect(small().style.getPropertyValue('--song-h')).toBe('25')
    })

    // While we develop, the styles stand in the page. In the build they are files.
    it('with the files of the build, which come from the cache, but not with the file of a stranger', async () => {
      const fileAt = (href) => ({ href, ownerNode: document.createElement('link') })
      const fetchFile = vi.fn(async (url) => new Response(`/* ${url} */ .mini { position: fixed }`))
      vi.stubGlobal('fetch', fetchFile)
      vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([fileAt(`${window.location.origin}/assets/index-1.css`), fileAt('https://translate.example/a.css')])

      await renderOpen()

      expect(fetchFile).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/assets/index-1.css`, { cache: 'force-cache' })
      expect(styleOf('.mini').position).toBe('fixed')
    })

    it('and follows it while it is open', async () => {
      await renderOpen()

      await act(async () => {
        page.dataset.theme = 'light'
        page.style.setProperty('--song-h', 200)
        page.style.setProperty('--song-c', 0.1)
      })

      expect(small()).toHaveAttribute('data-theme', 'light')
      expect(small().style.getPropertyValue('--song-h')).toBe('200')
      expect(small().style.getPropertyValue('--song-c')).toBe('0.1')
    })
  })

  describe('opens', () => {
    it('one window, also when it is pressed again before the window is there', async () => {
      let arrive
      requestWindow.mockImplementation(() => new Promise((resolve) => { arrive = () => resolve(openWindow()) }))
      renderPlayer()

      await press()
      await press()
      await act(async () => { arrive() })

      expect(requestWindow).toHaveBeenCalledOnce()
      expect(windowsNow()).toHaveLength(1)
      expect(button()).toHaveAttribute('aria-pressed', 'true')
    })

    it('and stays open after a double click', async () => {
      renderPlayer()

      await press(1)
      await press(2)

      expect(windowsNow()).toHaveLength(1)
    })

    // Chrome opens it by itself when somebody goes to another tab. Then there is no click and no button,
    // and it is only allowed while the browser waits for the answer.
    it('without the button too, and asks the browser at once', () => {
      render(<MiniWindow />)

      act(() => { useMiniWindowStore.getState().open() })

      expect(requestWindow).toHaveBeenCalledOnce()
    })

    it('nothing when the browser says no: everything stays as it was, and the next press tries again', async () => {
      requestWindow.mockRejectedValueOnce(new DOMException('No click', 'NotAllowedError'))
      renderPlayer()

      await press()
      expect(button()).toHaveAttribute('aria-pressed', 'false')
      expect(player()).toMatchObject({ isPlaying: true, progress: 30 })

      await press()
      expect(button()).toHaveAttribute('aria-pressed', 'true')
    })

    it('nothing without its styles: a white page with bare buttons is no player', async () => {
      const files = vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ href: `${window.location.origin}/assets/index-1.css` }])
      vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
      renderPlayer()

      await press()
      expect(windowsNow()).toHaveLength(0)
      expect(button()).toHaveAttribute('aria-pressed', 'false')

      files.mockRestore()
      await press()
      expect(windowsNow()).toHaveLength(1)
    })
  })

  describe('is not offered', () => {
    const tryToOpen = () => act(async () => { await useMiniWindowStore.getState().open() })

    it('where the browser cannot do it', async () => {
      delete window.documentPictureInPicture
      renderPlayer()
      expect(button()).toBeNull()

      await expect(tryToOpen()).resolves.toBeUndefined()
    })

    it.each([['a video of YouTube', video], ['no song', null]])('for %s', async (name, currentTrack) => {
      await show({ currentTrack })
      renderPlayer()
      expect(button()).toBeNull()

      await tryToOpen()
      expect(requestWindow).not.toHaveBeenCalled()
    })
  })

  describe('closes', () => {
    it('with a second press on its button', async () => {
      await renderOpen()

      await press()

      expect(windowsNow()).toHaveLength(0)
      expect(button()).toHaveAttribute('aria-pressed', 'false')
    })

    it('when the user closes it, and can be opened again', async () => {
      await renderOpen()

      await act(async () => { opened[0].close() })
      expect(button()).toHaveAttribute('aria-pressed', 'false')
      expect(player().isPlaying).toBe(true)

      await press()
      expect(windowsNow()).toHaveLength(1)
      expect(small().getByText('Song 1')).toBeInTheDocument()
    })

    it.each([
      ['when a video comes, because a video must be seen', () => show({ currentTrack: video })],
      ['when the player is closed', () => act(async () => { await player().clearPlaybackQueue() })],
      ['when the user signs out', () => act(async () => { await useAuthStore.getState().logout() })],
      ['when the login has run out', () => act(async () => { useAuthStore.setState({ user: null, isAuthenticated: false }) })],
    ])('%s', async (name, change) => {
      useAuthStore.setState({ user: { _id: 'me' }, isAuthenticated: true })
      await renderOpen()

      await change()

      expect(windowsNow()).toHaveLength(0)
      expect(useMiniWindowStore.getState().target).toBeNull()
    })

    it('when the player leaves the page', async () => {
      const { unmount } = await renderOpen()

      unmount()

      expect(windowsNow()).toHaveLength(0)
    })

    it('also when all this happens while the browser still opens it', async () => {
      let arrive
      requestWindow.mockImplementation(() => new Promise((resolve) => { arrive = () => resolve(openWindow()) }))
      renderPlayer()
      await press()

      await show({ currentTrack: video })
      await act(async () => { arrive() })

      expect(windowsNow()).toHaveLength(0)
      expect(useMiniWindowStore.getState().target).toBeNull()
    })
  })
})
