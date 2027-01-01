import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { runtime } from '@/config/runtime'
import { GENRES } from '@/domain/genres'
import { useAuthStore, useHomeStore, usePlayerStore } from '@/store'
import Search from './Search'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const SONGS = '/music/search/songs'
const ARTISTS = '/music/search/artists'
const ALL = '/music/all-songs'

describe('Search', () => {
  const { adapter } = apiClient.defaults
  const { playTrack } = usePlayerStore.getState()
  const song = (title) => ({ _id: title, title, artist: { username: 'Band' } })
  const Address = () => { const { pathname, search } = useLocation(); return <output>{pathname + search}</output> }

  const field = () => screen.getByRole('searchbox', { name: 'Search songs and artists' })
  const type = (words) => fireEvent.change(field(), { target: { value: words } })
  const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
  const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
  const search = async (words) => { type(words); await wait(runtime.searchDebounceMs + 50) }
  const found = () => within(screen.getByRole('list', { name: 'Songs' })).getAllByRole('listitem').map((row) => row.querySelector('strong').textContent)
  const recent = () => {
    const place = screen.queryByRole('region', { name: 'Recent searches' })
    return place ? within(place).getAllByRole('button').map((button) => button.textContent).filter((text) => text !== 'Clear') : []
  }
  const open = (path = '/search') => render(<MemoryRouter initialEntries={[path]}><Search /><Address /></MemoryRouter>)

  let answers
  let requests
  let isHere

  // answers: the data, or an error with its status and message. isHere: a promise the answers have to wait for.
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    requests = []
    isHere = null
    answers = { [SONGS]: { results: [song('Tera Hua'), song('Tera Ghata')] }, [ARTISTS]: { results: [] } }
    apiClient.defaults.adapter = async (config) => {
      if (config.url.startsWith('/music/search')) requests.push([config.url, config.params])
      const data = answers[config.url] || {}
      await isHere
      if (data.status) throw new AxiosError('failed', 'ERR', config, null, { status: data.status, data })
      return { data, status: 200, headers: {}, config }
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    usePlayerStore.setState({ playTrack })
    useHomeStore.setState(useHomeStore.getInitialState(), true)
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // The field stays at the top of the screen, so other words are typed in the middle of a long list.
  it.each([
    ['other words', '/search?q=tera', () => type('mann')],
    ['the cross', '/search?q=tera', () => press('Clear search')],
    ['words from before', '/search', () => press('tera')],
    ['a kind', '/search', () => press('Punjabi')],
  ])('begins at its top after %s', async (name, path, change) => {
    window.localStorage.setItem('recentSearches', JSON.stringify(['tera']))
    answers[ALL] = { songs: [{ ...song('Lahore'), genre: 'Punjabi' }] }
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    open(path)
    await wait(1000)
    vi.stubGlobal('scrollY', 900)
    expect(scrollTo).not.toHaveBeenCalled() // somebody who comes back stands where he was

    await change()

    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  })

  it('searches songs and artists when somebody stops typing, not with every letter', async () => {
    open()

    type('t')
    await wait(100)
    type('te')
    await wait(100)
    type('tera')
    await wait(runtime.searchDebounceMs - 50)
    expect(requests).toEqual([])

    await wait(100)
    expect(requests).toEqual([[SONGS, { q: 'tera' }], [ARTISTS, { q: 'tera' }]])
    expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])
  })

  it('does not say "No match" before it has searched', async () => {
    open()

    type('tera')
    await wait(100)

    expect(screen.queryByText(/No match/)).toBeNull()
  })

  it('keeps the old songs on the page while the new ones are on their way', async () => {
    open()
    await search('tera')

    const { promise, resolve: answer } = Promise.withResolvers()
    isHere = promise
    answers[SONGS] = { results: [song('Tera Ghata')] }
    await search('tera g')
    expect(requests).toHaveLength(4)
    expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])

    answer()
    await wait(0)
    expect(found()).toEqual(['Tera Ghata'])
  })

  it('finds all songs of a kind by one tap on it, or by its name in small letters', async () => {
    open()
    await wait(0)

    await press('Punjabi')
    await wait(runtime.searchDebounceMs)
    expect(field()).toHaveValue('Punjabi')
    expect(requests[0]).toEqual([SONGS, { q: 'Punjabi', genre: 'Punjabi' }])

    requests = []
    await search('sufi')
    expect(requests[0]).toEqual([SONGS, { q: 'sufi', genre: 'Sufi' }])
  })

  describe('the kinds of songs', () => {
    const kinds = () => within(screen.getByRole('region', { name: 'Kinds of songs' })).queryAllByRole('button').map((tile) => tile.textContent)
    const ofKind = (genre) => ({ ...song(genre), genre })

    it('are only those that have songs, in the order friends look for them', async () => {
      answers[ALL] = { songs: [ofKind('Jazz'), ofKind('Sufi'), ofKind('Punjabi'), ofKind('Sufi'), ofKind('Other')] }
      open()
      expect(kinds()).toEqual([]) // nobody knows yet

      await wait(0)

      expect(kinds()).toEqual(['Punjabi', 'Sufi', 'Jazz'])
    })

    it('are there at once for somebody who comes from Home', () => {
      useHomeStore.setState({ popular: [ofKind('Bollywood')], own: [ofKind('Hip-Hop')], isLoading: false })
      open()

      expect(kinds()).toEqual(['Bollywood', 'Hip-Hop'])
    })

    it('are all there when the songs do not come', async () => {
      answers[ALL] = { status: 500, message: 'broken' }
      open()
      await wait(0)

      expect(kinds()).toHaveLength(GENRES.length)
    })

    it('are all there when only the known songs did not come', () => {
      useHomeStore.setState({ popular: [], own: [ofKind('Lofi')], errors: { popular: 'broken' }, isLoading: false, load: async () => {} })
      open()

      expect(kinds()).toHaveLength(GENRES.length)
    })
  })

  it('plays a song with the others that were found after it', async () => {
    const play = vi.fn()
    usePlayerStore.setState({ playTrack: play })
    open()
    await search('tera')

    await press('Play Tera Ghata by Band')

    expect(play.mock.lastCall.slice(0, 3)).toEqual([song('Tera Ghata'), [song('Tera Hua'), song('Tera Ghata')], 1])
  })

  describe('the words in the address', () => {
    it('are kept, so the way back finds them again', async () => {
      open()
      expect(screen.getByRole('status')).toHaveTextContent('/search')

      await search('tera hua')

      expect(screen.getByRole('status')).toHaveTextContent('/search?q=tera+hua')
    })

    it('are searched at once when somebody opens such a link', async () => {
      open('/search?q=tera')
      await wait(0)

      expect(field()).toHaveValue('tera')
      expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])
      expect(screen.getByRole('status')).toHaveTextContent('/search?q=tera')
    })

    it('go away with the cross, which also puts the cursor back', async () => {
      open('/search?q=tera')
      await wait(0)

      await press('Clear search')
      await wait(runtime.searchDebounceMs)

      expect(field()).toHaveFocus()
      expect(screen.getByRole('status').textContent).toBe('/search')
      expect(screen.getByRole('region', { name: 'Kinds of songs' })).toBeInTheDocument()
    })
  })

  describe('for somebody who comes back from another page', () => {
    const visitAndLeave = async () => {
      const { unmount } = open('/search?q=tera')
      await wait(0)
      unmount()
    }

    it('are there at once and in their old order, so the page stands where it was', async () => {
      await visitAndLeave()
      // The second one was played meanwhile, so on the server it is the first one now. It has a better name too.
      answers[SONGS] = { results: [{ ...song('Tera Ghata'), title: 'Tera Ghata (Live)' }, song('Tera Hua')] }

      open('/search?q=tera')
      expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])

      await wait(0)
      expect(found()).toEqual(['Tera Hua', 'Tera Ghata (Live)'])
    })

    it('stay there without the internet', async () => {
      await visitAndLeave()
      answers[SONGS] = { status: 500, message: 'Something went wrong' }

      open('/search?q=tera')
      await wait(0)

      expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    })

    it('are there also when they came at the second try', async () => {
      const list = answers[SONGS]
      answers[SONGS] = { status: 500, message: 'Something went wrong' }
      const { unmount } = open('/search?q=second+try')
      await wait(0)
      answers[SONGS] = list
      await press('Retry')
      unmount()

      open('/search?q=second+try')

      expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])
    })

    it('get a new song a moment later', async () => {
      await visitAndLeave()
      answers[SONGS] = { results: [song('Tera Yaar'), song('Tera Hua'), song('Tera Ghata')] }

      open('/search?q=tera')
      await wait(0)

      expect(found()).toEqual(['Tera Yaar', 'Tera Hua', 'Tera Ghata'])
    })

    it('do not stand there for other words, or for another user', async () => {
      await visitAndLeave()
      const other = open('/search?q=sajna')
      expect(screen.queryByText('Tera Hua')).toBeNull()
      other.unmount()

      await visitAndLeave()
      act(() => useAuthStore.setState({ user: { _id: 'zoe' } }))
      open('/search?q=tera')
      expect(screen.queryByText('Tera Hua')).toBeNull()
      act(() => useAuthStore.setState({ user: null }))
    })
  })

  describe('the recent searches', () => {
    it('have only words that led to a song', async () => {
      open()
      await search('ter')
      await search('tera')
      await press('Play Tera Hua by Band')
      await search('xyz')

      type('')

      expect(recent()).toEqual(['tera'])
    })

    it('have the words that somebody sent with Enter, also a fast one', async () => {
      open()
      await search('te')
      type('tera')
      fireEvent.submit(screen.getByRole('search'))
      await wait(runtime.searchDebounceMs)

      type('')

      expect(recent()).toEqual(['tera'])
    })

    it('have every search once, the newest first, and not more than six', async () => {
      window.localStorage.setItem('recentSearches', JSON.stringify(['a', 'b', 'c', 'Tera', 'd', 'e']))
      open()
      expect(recent()).toEqual(['a', 'b', 'c', 'Tera', 'd', 'e'])

      await search('tera')
      await press('Play Tera Hua by Band')
      type('')
      expect(recent()).toEqual(['tera', 'a', 'b', 'c', 'd', 'e'])

      await search('new')
      await press('Play Tera Hua by Band')
      type('')
      expect(recent()).toEqual(['new', 'tera', 'a', 'b', 'c', 'd'])
      expect(JSON.parse(window.localStorage.getItem('recentSearches'))).toEqual(recent())
    })

    it('search again at one tap, and can be cleared', async () => {
      window.localStorage.setItem('recentSearches', JSON.stringify(['tera']))
      open()

      await press('tera')
      await wait(runtime.searchDebounceMs)
      expect(found()).toEqual(['Tera Hua', 'Tera Ghata'])

      await press('Clear search')
      await press('Clear')
      expect(recent()).toEqual([])
    })
  })

  it('says that nothing was found, with the words', async () => {
    answers[SONGS] = { results: [] }
    open()

    await search('qwertz')

    expect(screen.getByRole('heading', { name: 'No match for “qwertz”' })).toBeInTheDocument()
  })

  it('says what went wrong, and tries the same words again', async () => {
    answers[SONGS] = { status: 429, message: 'Too many searches. Wait a moment.' }
    open()
    await search('tera')
    expect(screen.getByText('Too many searches. Wait a moment.')).toBeInTheDocument()
    expect(screen.queryByText(/No match/)).toBeNull()

    answers[SONGS] = { results: [song('Tera Hua')] }
    await press('Retry')

    expect(requests.at(-2)).toEqual([SONGS, { q: 'tera' }])
    expect(found()).toEqual(['Tera Hua'])
    expect(screen.queryByText('Too many searches. Wait a moment.')).toBeNull()
  })

  describe('an artist', () => {
    beforeEach(() => { answers[ARTISTS] = { results: [{ _id: 'band', username: 'Band' }] } })

    it('tells about the artist when it is the only one', async () => {
      const band = { _id: 'band', username: 'Band', bio: 'Songs for the road' }
      answers[ARTISTS] = { results: [band] }
      open()
      await search('band')
      expect(screen.getByText('Songs for the road')).toBeInTheDocument()

      answers[ARTISTS] = { results: [band, { _id: 'bandits', username: 'Bandits' }] }
      await search('ban')
      expect(screen.queryByText('Songs for the road')).toBeNull()
    })

    it('plays all own songs at one tap', async () => {
      const play = vi.fn()
      usePlayerStore.setState({ playTrack: play })
      answers['/music/artist/band/songs'] = { songs: [song('One'), song('Two')] }
      open()
      await search('band')

      await press('Play songs by Band')
      await wait(0)

      expect(play).toHaveBeenCalledWith(song('One'), [song('One'), song('Two')], 0)
    })

    it('without songs gets a message', async () => {
      const heard = vi.fn()
      window.addEventListener('toast', heard, { once: true })
      answers['/music/artist/band/songs'] = { songs: [] }
      open()
      await search('band')

      await press('Play songs by Band')
      await wait(0)

      expect(heard.mock.lastCall[0].detail.message).toBe('Band has no songs yet.')
    })
  })
})
