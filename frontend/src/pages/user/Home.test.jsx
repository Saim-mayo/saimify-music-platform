import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { GENRES } from '@/domain/genres'
import useHomeData from '@/features/home/useHomeData'
import { useAuthStore, useHomeStore, usePlayerStore } from '@/store'
import { youtubeMedia } from '@/store/youtubeMedia'
import Home from './Home'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))
vi.mock('@/features/home/useHomeData', () => ({ default: vi.fn() }))

const song = (n, genre) => ({ _id: `song-${n}`, title: `Song ${n}`, source: 'youtube', youtubeId: `video-${n}`, artistName: 'Singer', genre })
const popular = [song(1, 'Bollywood'), song(2, 'Pakistani'), song(3, 'Bollywood'), song(4, 'Pakistani')]
const own = (n) => ({ _id: `own-${n}`, title: `Own ${n}`, artist: { username: 'Band' } })
const album = { _id: 'album/1', title: 'First album', artist: { username: 'Band' }, musics: [{ _id: 'own-1' }, { _id: 'own-2' }] }

describe('Home', () => {
  const { playTrack, togglePlay } = usePlayerStore.getState()
  const { adapter } = apiClient.defaults
  const play = vi.fn()
  const reload = vi.fn()

  const dataOf = ({ popular: songs = [], history: heard = [], ...data }) => ({ shown: { songs, heard }, own: [], albums: [], errors: {}, isLoading: false, reload, ...data })
  const show = (data = {}, user = {}) => {
    useHomeData.mockReturnValue(dataOf(data))
    useAuthStore.setState({ user })
    return render(<MemoryRouter><Home /></MemoryRouter>)
  }

  const deck = () => screen.queryByRole('region', { name: 'Popular songs' })
  const kinds = () => screen.queryByRole('region', { name: 'Songs by kind' })
  const background = () => screen.queryByRole('region', { name: 'Background play' })
  const headings = () => screen.queryAllByRole('heading', { level: 2 }).map((node) => node.textContent)
  const titlesIn = (place) => [...place.querySelectorAll('.song-name strong')].map((title) => title.textContent)

  beforeEach(() => {
    vi.clearAllMocks()
    // The big covers of this day: 2 (Pakistani), 1 (Bollywood), 4, 3.
    vi.spyOn(Date, 'now').mockReturnValue(0)
    vi.spyOn(youtubeMedia, 'prepare').mockImplementation(() => {})
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    usePlayerStore.setState({ playTrack: play })
  })

  afterEach(() => {
    usePlayerStore.setState({ playTrack, togglePlay, currentTrack: null, queue: [], currentIndex: 0, isPlaying: false, isOver: false, isStageOpen: false, playbackContext: null, progress: 0, duration: 0 })
    useAuthStore.setState({ user: null })
    useHomeStore.setState(useHomeStore.getInitialState(), true)
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('the big covers', () => {
    // jsdom has no layout: every cover is 300 px wide here.
    const WIDTH = 300
    const swipeTo = (index) => {
      const track = deck().querySelector('.deck-track')
      ;[...track.children].forEach((cover, i) => Object.defineProperties(cover, { offsetLeft: { value: i * WIDTH, configurable: true }, offsetWidth: { value: WIDTH, configurable: true } }))
      track.scrollLeft = index * WIDTH
      fireEvent.scroll(track)
    }

    it('play at one click, with the whole list after them', () => {
      const many = [...popular, ...[5, 6, 7, 8, 9, 10].map((n) => song(n, 'Bollywood'))]
      show({ popular: many })
      const covers = within(deck()).getAllByRole('button', { name: /^Play Song \d+ by Singer$/ })
      expect(covers.map((cover) => cover.getAttribute('aria-label').match(/\d+/)[0])).toEqual(['2', '1', '4', '3', '5', '6', '7', '8'])

      fireEvent.click(covers[2])

      const [track, queue, place] = play.mock.lastCall
      expect(track).toBe(popular[3])
      expect(queue.map((item) => item.title)).toEqual([2, 1, 4, 3, 5, 6, 7, 8, 9, 10].map((n) => `Song ${n}`))
      expect(place).toBe(2)
    })

    it('say under every one of them that the song comes from YouTube', () => {
      show({ popular })

      expect(within(deck()).getAllByRole('img', { name: 'YouTube' })).toHaveLength(popular.length)
    })

    it('change the name, the heart, the play button and the light when somebody swipes', async () => {
      const light = () => document.documentElement.style.getPropertyValue('--song-h')
      await act(async () => { show({ popular }) })
      expect(deck()).toHaveTextContent('Song 2')
      expect(light()).toBe('160')

      swipeTo(1)

      expect(deck()).toHaveTextContent('Song 1')
      expect(deck()).not.toHaveTextContent('Song 2')
      expect(light()).toBe('30')
      fireEvent.click(within(deck()).getByRole('button', { name: 'Play Song 1' }))
      expect(play.mock.lastCall[0]).toBe(popular[0])
      expect(play.mock.lastCall[2]).toBe(1)
    })

    it('turn with two keys on a laptop, which end with the list', () => {
      show({ popular: popular.slice(0, 2) })
      swipeTo(0)
      const track = deck().querySelector('.deck-track')
      track.scrollBy = ({ left }) => swipeTo((track.scrollLeft + left) / WIDTH)
      const key = (name) => within(deck()).getByRole('button', { name })
      expect(key('Previous cover')).toBeDisabled()

      fireEvent.click(key('Next cover'))
      expect(deck()).toHaveTextContent('Song 2')
      expect(key('Next cover')).toBeDisabled()

      fireEvent.click(key('Previous cover'))
      expect(deck()).toHaveTextContent('Song 1')
    })

    it.each([['glides', false, 'smooth'], ['is there at once for somebody who asked for less motion', true, 'auto']])('the next one %s', (name, isCalm, behavior) => {
      vi.stubGlobal('matchMedia', (query) => ({ matches: isCalm && query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }))
      show({ popular })
      const track = deck().querySelector('.deck-track')
      track.scrollBy = vi.fn()

      fireEvent.click(within(deck()).getByRole('button', { name: 'Next cover' }))

      expect(track.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior }))
    })

    it('make room for the next songs while a song plays', () => {
      usePlayerStore.setState({ currentTrack: popular[0], queue: popular, currentIndex: 0, isStageOpen: true })
      show({ popular })

      expect(deck()).toBeNull()
      expect(titlesIn(screen.getByRole('region', { name: 'Up next' }))).toEqual(['Song 2', 'Song 3', 'Song 4'])
      expect(kinds()).toBeInTheDocument()
    })
  })

  describe('the kinds of songs', () => {
    it('share one place: a tap on a kind shows its songs', () => {
      show({ popular })
      expect(within(kinds()).getByRole('button', { name: 'Pakistani' })).toHaveAttribute('aria-pressed', 'true')
      expect(titlesIn(kinds())).toEqual(['Song 2', 'Song 4'])

      fireEvent.click(within(kinds()).getByRole('button', { name: 'Bollywood' }))

      expect(within(kinds()).getByRole('button', { name: 'Bollywood' })).toHaveAttribute('aria-pressed', 'true')
      expect(within(kinds()).getByRole('button', { name: 'Pakistani' })).toHaveAttribute('aria-pressed', 'false')
      expect(titlesIn(kinds())).toEqual(['Song 1', 'Song 3'])
      expect(within(kinds()).queryByRole('link')).toBeNull() // no way to all of them: they are here
    })

    it('stay at the chosen one for somebody who comes back to Home', () => {
      const { unmount } = show({ popular })
      fireEvent.click(within(kinds()).getByRole('button', { name: 'Bollywood' }))
      unmount()

      show({ popular })

      expect(within(kinds()).getByRole('button', { name: 'Bollywood' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('and that one is seen, although it stands far to the right on a phone', () => {
      // jsdom has no layout: each chip is 100 px wide here, and 300 px of the row are on the screen.
      const sizes = { offsetLeft: (chip) => 20 + 100 * [...chip.parentElement.children].indexOf(chip), offsetWidth: () => 100, clientWidth: () => 300 }
      for (const [name, sizeOf] of Object.entries(sizes)) {
        vi.spyOn(name === 'clientWidth' ? Element.prototype : HTMLElement.prototype, name, 'get').mockImplementation(function size() {
          return this.matches('.kinds-head .chip') ? sizeOf(this) : this.matches('.kinds-head') ? { offsetLeft: 20, clientWidth: 300 }[name] ?? 0 : 0
        })
      }
      const row = () => kinds().querySelector('.kinds-head')
      const all = [...GENRES, ...GENRES].map(({ name }, i) => song(i, name))
      const { unmount } = show({ popular: all })
      expect(row().scrollLeft).toBeLessThanOrEqual(0) // a browser takes this for 0
      fireEvent.click(within(kinds()).getByRole('button', { name: 'Classical' }))
      unmount()

      show({ popular: all })

      const place = 100 * (1 + GENRES.findIndex(({ name }) => name === 'Classical')) // after the play key
      expect(row().scrollLeft).toBeLessThanOrEqual(place)
      expect(row().scrollLeft + 300).toBeGreaterThanOrEqual(place + 100)
    })

    it('are kinds of music and nothing else, so what plays in the background has a place of its own', () => {
      show({ popular, own: [own(1)], albums: [album] })

      expect(within(kinds()).getAllByRole('button', { pressed: false }).map((chip) => chip.textContent)).toEqual(['Bollywood'])
      expect(within(kinds()).queryByText(/background/i)).toBeNull()
      expect(background()).toBeInTheDocument()
    })

    it('are not there when the known songs did not come', () => {
      show({ own: [own(1)], errors: { popular: 'Unable to load the songs.' } })

      expect(kinds()).toBeNull()
      expect(background()).toBeInTheDocument()
    })

    it('play as a whole at one click', () => {
      show({ popular })

      fireEvent.click(screen.getByRole('button', { name: 'Play all of Pakistani' }))
      expect(play).toHaveBeenLastCalledWith(popular[1], [popular[1], popular[3]], 0)

      fireEvent.click(screen.getByRole('button', { name: 'Bollywood' }))
      fireEvent.click(screen.getByRole('button', { name: 'Play all of Bollywood' }))
      expect(play).toHaveBeenLastCalledWith(popular[0], [popular[0], popular[2]], 0)
    })
  })

  describe('a kind with many songs', () => {
    const many = Array.from({ length: 30 }, (_, i) => song(i + 1, 'Punjabi'))
    const wayToAll = () => within(kinds()).getByRole('link')

    it('shows eleven and the way to all of them, and plays them all', () => {
      show({ popular: many })
      expect(titlesIn(kinds())).toHaveLength(11)
      expect(wayToAll()).toHaveTextContent('All 30 Punjabi songs')
      expect(wayToAll()).toHaveAttribute('href', '/search?q=Punjabi')

      fireEvent.click(screen.getByRole('button', { name: 'Play all of Punjabi' }))

      expect(play.mock.lastCall[1]).toHaveLength(30)
    })

    it('counts the free songs of this genre too: they stand on the same page', () => {
      show({ popular: many, own: [{ ...own(1), genre: 'Punjabi' }, { ...own(2), genre: 'Pop' }] })

      expect(wayToAll()).toHaveTextContent('All 31 Punjabi songs')
    })

    it('leaves out what stands in another place of Home, when it has only a few others', () => {
      show({ popular: many.slice(0, 13) })
      const covers = within(deck()).getAllByRole('button', { name: /^Play .+ by / }).map((cover) => cover.getAttribute('aria-label').match(/Song \d+/)[0])
      expect(covers).toHaveLength(8)

      const songs = titlesIn(kinds())

      expect(songs).toHaveLength(5)
      expect(songs.filter((title) => covers.includes(title))).toEqual([])
      expect(wayToAll()).toHaveTextContent('All 13 Punjabi songs')
    })

    it('has three songs at least, also when all of them are big covers', () => {
      show({ popular: many.slice(0, 5) })

      expect(titlesIn(kinds())).toHaveLength(3)
      expect(wayToAll()).toHaveTextContent('All 5 Punjabi songs')
    })
  })

  describe('the music for a locked phone', () => {
    const songs = [own(1), own(2), own(3)]

    it('says what it is good for, who made it, and how own files get there', () => {
      show({ popular, own: songs, albums: [album] })

      expect(within(background()).getByText(/Goes on when the screen is off/)).toBeInTheDocument()
      const licences = within(background()).getByRole('link', { name: 'Artists and licences' })
      expect(licences).toHaveAttribute('href', '/credits.html')
      expect(licences).toHaveAttribute('target', '_blank') // in the same tab the music would stop
      expect(within(background()).getByRole('link', { name: 'Add your files' })).toHaveAttribute('href', '/library?show=files')
    })

    it('shows an album once and its songs in it, and a song without an album beside it', () => {
      show({ popular, own: songs, albums: [album] })

      expect(titlesIn(background())).toEqual(['First album', 'Own 3'])
      expect(within(background()).getByRole('link', { name: /First album/ })).toHaveAttribute('href', '/albums/album%2F1')
    })

    it('plays the whole album at a tap on its cover, and stops it at the next one', () => {
      const pause = vi.fn()
      show({ popular, own: songs, albums: [album] })

      fireEvent.click(within(background()).getByRole('button', { name: 'Play the album First album by Band' }))

      expect(play.mock.lastCall[0]).toEqual(own(1))
      expect(play.mock.lastCall[1]).toEqual([own(1), own(2)])

      const from = play.mock.lastCall[3]
      act(() => usePlayerStore.setState({ currentTrack: own(1), queue: [own(1), own(2)], isPlaying: true, isStageOpen: true, playbackContext: from, togglePlay: pause }))
      fireEvent.click(within(background()).getByRole('button', { name: 'Pause the album First album by Band' }))
      expect(pause).toHaveBeenCalledOnce()
      expect(play).toHaveBeenCalledOnce()
    })

    it('begins an album that is over from its first song, and goes on with one that was paused', () => {
      const goOn = vi.fn()
      show({ popular, own: songs, albums: [album] })
      const press = () => fireEvent.click(within(background()).getByRole('button', { name: 'Play the album First album by Band' }))
      press()
      const from = play.mock.lastCall[3]
      const lastSong = { currentTrack: own(2), queue: [own(1), own(2)], currentIndex: 1, isPlaying: false, isStageOpen: true, playbackContext: from, duration: 200, togglePlay: goOn }

      act(() => usePlayerStore.setState({ ...lastSong, progress: 95 }))
      press()
      expect(goOn).toHaveBeenCalledOnce()
      // Paused at its very beginning, or still on its way.
      act(() => usePlayerStore.setState({ ...lastSong, progress: 0, duration: 0 }))
      press()
      expect(goOn).toHaveBeenCalledTimes(2)
      expect(play).toHaveBeenCalledOnce()

      // At the end the player stays at the last song, and its time is 0 again. Without a length it could not be played.
      for (const duration of [200, 0]) {
        act(() => usePlayerStore.setState({ ...lastSong, isOver: true, duration, progress: 0 }))
        press()
      }
      expect(goOn).toHaveBeenCalledTimes(2)
      expect(play).toHaveBeenCalledTimes(3)
      expect(play.mock.lastCall.slice(0, 3)).toEqual([own(1), [own(1), own(2)], 0])

      // The last one has just begun again, by a key of the browser that the player only hears of: the key stops it.
      act(() => usePlayerStore.setState({ ...lastSong, isPlaying: true, isOver: true, progress: 0 }))
      fireEvent.click(within(background()).getByRole('button', { name: 'Pause the album First album by Band' }))
      expect(goOn).toHaveBeenCalledTimes(3)
    })

    it('is there also in an app without any other song', () => {
      show({ own: songs, albums: [album] })

      expect(deck()).toBeNull()
      expect(kinds()).toBeNull()
      expect(background()).toBeInTheDocument()
      expect(youtubeMedia.prepare).not.toHaveBeenCalled()
    })
  })

  describe('the shelves', () => {
    it('show a song of the history once, and play it with its shelf', () => {
      show({ history: [own(1), own(2), own(1)] })
      const recent = screen.getByRole('region', { name: 'Recently played' })
      expect(titlesIn(recent)).toEqual(['Own 1', 'Own 2'])

      fireEvent.click(within(recent).getByRole('button', { name: 'Play Own 2 by Band' }))

      expect(play.mock.lastCall[0]).toEqual(own(2))
      expect(play.mock.lastCall[1]).toEqual([own(1), own(2)])
      expect(play.mock.lastCall[2]).toBe(1)
    })

    it('show what is played most, the first place first', () => {
      const counts = [2, 0, 9, 5]
      show({ popular: popular.map((item, i) => ({ ...item, playCount: counts[i] })), history: [own(1)] })

      expect(headings()).toEqual(['Recently played', 'Most played'])
      expect(titlesIn(screen.getByRole('region', { name: 'Most played' }))).toEqual(['Song 3', 'Song 4', 'Song 1'])
    })

    it('are not there without songs, so no heading stands over nothing', () => {
      show({ popular })

      expect(headings()).toEqual([])
    })
  })

  // Loading it takes seconds, and a phone starts a video more surely when it is there at the tap.
  it('loads the player of YouTube before the first tap', () => {
    show({ popular })

    expect(youtubeMedia.prepare).toHaveBeenCalled()
  })

  it('shows places for the songs at the first visit, and later the songs of the last one', () => {
    const { unmount } = show({ isLoading: true })
    expect(screen.getByRole('status', { name: 'Loading songs' })).toBeInTheDocument()
    unmount()

    show({ isLoading: true, popular })
    expect(screen.queryByRole('status', { name: 'Loading songs' })).toBeNull()
    expect(deck()).toBeInTheDocument()
  })

  it('says that there are no songs only when it is sure', () => {
    const { unmount } = show()
    expect(screen.getByRole('heading', { name: 'No songs yet' })).toBeInTheDocument()
    unmount()

    for (const data of [{ isLoading: true }, { errors: { popular: 'Unable to load the songs.' } }, { own: [own(1)] }]) {
      const page = show(data)
      expect(screen.queryByText('No songs yet')).toBeNull()
      page.unmount()
    }
  })

  it('says what did not load, shows the rest and tries again', () => {
    show({ popular, errors: { history: 'Unable to load your recent listens.' } })
    expect(screen.getByText('Unable to load your recent listens.')).toBeInTheDocument()
    expect(deck()).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(reload).toHaveBeenCalledOnce()
  })

  it('tells a demo visitor at the end of the page, after the music', () => {
    const { container } = show({ popular }, { isDemo: true })

    expect(container.querySelector('.home').lastElementChild).toHaveTextContent('Demo account')
  })

  it('shows the line of the demo together with the songs, so it does not jump down when they come', () => {
    const { unmount } = show({ isLoading: true }, { isDemo: true })
    expect(screen.queryByText(/Demo account/)).toBeNull()
    unmount()

    show({ errors: { popular: 'No connection' } }, { isDemo: true })
    expect(screen.getByText(/Demo account/)).toBeInTheDocument()
  })

  it('says nothing about a demo to everybody else', () => {
    show({ popular })

    expect(screen.queryByText(/Demo account/)).toBeNull()
  })
})
