import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { useAuthStore } from '@/store'
import PlaylistChoice from './PlaylistChoice'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

describe('PlaylistChoice', () => {
  const { adapter } = apiClient.defaults
  const road = { _id: 'road', title: 'Road trip', songs: [] }
  const gym = { _id: 'gym', title: 'Gym', songs: [{ _id: 'other' }, { _id: 'my-song' }] }
  const playlist = (name) => screen.getByRole('button', { name })
  const press = (name) => act(async () => { fireEvent.click(playlist(name)) })
  let answers
  let requests

  const show = async () => {
    render(<PlaylistChoice songId="my-song" />)
    await screen.findByRole('button', { name: /Road trip/ })
  }
  const nameIt = async (name) => {
    await press('New playlist')
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of the playlist' }), { target: { value: name } })
  }

  // answers: the data, or an error with its status and message.
  beforeEach(() => {
    requests = []
    answers = {
      '/playlists/user': { playlists: [road, gym] },
      '/playlists/add-song': { playlist: { ...road, songs: [{ _id: 'my-song' }] } },
      '/playlists/remove-song': { playlist: { ...gym, songs: [{ _id: 'other' }] } },
    }
    apiClient.defaults.adapter = async (config) => {
      requests.push([config.url, config.data && JSON.parse(config.data)])
      const data = answers[config.url]
      if (data.status) throw new AxiosError('failed', 'ERR', config, null, { status: data.status, data })
      return { data, status: 200, headers: {}, config }
    }
  })

  afterEach(() => {
    apiClient.defaults.adapter = adapter
    // Another user: the lists from the last time are forgotten.
    act(() => {
      useAuthStore.setState({ user: { _id: 'somebody' } })
      useAuthStore.setState({ user: null })
    })
  })

  it('shows which playlists have the song, and how many songs they have', async () => {
    await show()

    expect(playlist(/Road trip/)).toHaveAttribute('aria-pressed', 'false')
    expect(playlist(/Road trip/)).toHaveTextContent('0 songs')
    expect(playlist(/Gym/)).toHaveAttribute('aria-pressed', 'true')
    expect(playlist(/Gym/)).toHaveTextContent('2 songs')
  })

  it('puts the song in with one tap', async () => {
    await show()

    await press(/Road trip/)

    expect(requests.at(-1)).toEqual(['/playlists/add-song', { playlistId: 'road', songId: 'my-song' }])
    expect(playlist(/Road trip/)).toHaveAttribute('aria-pressed', 'true')
    expect(playlist(/Road trip/)).toHaveTextContent(/1 song$/)
  })

  it('takes the song out with the next tap', async () => {
    await show()

    await press(/Gym/)

    expect(requests.at(-1)).toEqual(['/playlists/remove-song', { playlistId: 'gym', songId: 'my-song' }])
    expect(playlist(/Gym/)).toHaveAttribute('aria-pressed', 'false')
    expect(playlist(/Gym/)).toHaveTextContent(/1 song$/)
  })

  it('makes a new playlist and puts the song in', async () => {
    answers['/playlists'] = { playlist: { _id: 'rain', title: 'Rain', songs: [] } }
    answers['/playlists/add-song'] = { playlist: { _id: 'rain', title: 'Rain', songs: [{ _id: 'my-song' }] } }
    await show()

    await nameIt('  Rain ')
    await press('Create')

    expect(requests.slice(-2)).toEqual([['/playlists', { title: 'Rain' }], ['/playlists/add-song', { playlistId: 'rain', songId: 'my-song' }]])
    expect(playlist(/Rain/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('says why the server refused, and changes nothing', async () => {
    answers['/playlists/add-song'] = { status: 403, message: 'Song is not available to add' }
    await show()

    await press(/Road trip/)

    expect(screen.getByRole('alert')).toHaveTextContent('Song is not available to add')
    expect(playlist(/Road trip/)).toHaveAttribute('aria-pressed', 'false')

    answers['/playlists/add-song'] = { playlist: { ...road, songs: [{ _id: 'my-song' }] } }
    await press(/Road trip/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the name in the field when the playlist could not be made', async () => {
    answers['/playlists'] = { status: 409, message: 'Playlist already exists' }
    await show()

    await nameIt('Gym')
    await press('Create')

    expect(screen.getByRole('alert')).toHaveTextContent('Playlist already exists')
    expect(screen.getByRole('textbox')).toHaveValue('Gym')
    expect(requests.at(-1)[0]).toBe('/playlists')
  })

  it('says that the playlists did not load, and can still make a new one', async () => {
    answers['/playlists/user'] = { status: 500, message: 'The server is tired' }
    render(<PlaylistChoice songId="my-song" />)

    expect(await screen.findByRole('alert')).toHaveTextContent('The server is tired')
    expect(playlist('New playlist')).toBeInTheDocument()
  })

  it('has a search field for a long list only', async () => {
    const lists = (count) => ({ playlists: Array.from({ length: count }, (_, n) => ({ _id: `list-${n}`, title: `Road trip ${n + 1}`, songs: [] })) })
    answers['/playlists/user'] = lists(8)
    const { unmount } = render(<PlaylistChoice songId="my-song" />)
    await screen.findByRole('button', { name: /Road trip 8/ })
    expect(screen.queryByRole('searchbox')).toBeNull()
    unmount()

    answers['/playlists/user'] = lists(9)
    render(<PlaylistChoice songId="my-song" />)
    const field = await screen.findByRole('searchbox', { name: 'Search your playlists' })
    fireEvent.change(field, { target: { value: '9 road' } })
    expect(screen.getAllByRole('button', { name: /Road trip/ })).toHaveLength(1)

    fireEvent.change(field, { target: { value: 'gym' } })
    expect(screen.getByText('No playlist with these words.')).toBeInTheDocument()
  })

  describe('while the lists are on their way', () => {
    it('keeps a place for them', async () => {
      render(<PlaylistChoice songId="my-song" />)
      expect(screen.getByRole('status', { name: 'Loading your playlists' })).toBeInTheDocument()

      await screen.findByRole('button', { name: /Road trip/ })
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('shows the ones from the last time at once, and then the new ones', async () => {
      const first = render(<PlaylistChoice songId="my-song" />)
      await screen.findByRole('button', { name: /Road trip/ })
      first.unmount()
      answers['/playlists/user'] = { playlists: [gym] }

      render(<PlaylistChoice songId="my-song" />)
      expect(playlist(/Road trip/)).toBeInTheDocument()
      expect(screen.queryByRole('status')).toBeNull()

      await act(async () => {})
      expect(screen.queryByRole('button', { name: /Road trip/ })).toBeNull()
      expect(playlist(/Gym/)).toBeInTheDocument()
    })

    it('shows nothing old after a change on another page', async () => {
      const first = render(<PlaylistChoice songId="my-song" />)
      await screen.findByRole('button', { name: /Gym/ })
      first.unmount()

      window.dispatchEvent(new CustomEvent('library:refresh'))
      render(<PlaylistChoice songId="my-song" />)

      expect(screen.queryByRole('button', { name: /Gym/ })).toBeNull()
      await act(async () => {})
    })

    it('keeps what was tapped meanwhile, the answer is older', async () => {
      const first = render(<PlaylistChoice songId="my-song" />)
      await screen.findByRole('button', { name: /Road trip/ })
      first.unmount()
      const { adapter: answerAtOnce } = apiClient.defaults
      let arrive
      apiClient.defaults.adapter = async (config) => {
        const answer = await answerAtOnce(config)
        if (config.url === '/playlists/user') await new Promise((resolve) => { arrive = resolve })
        return answer
      }

      render(<PlaylistChoice songId="my-song" />)
      await press(/Road trip/)
      await act(async () => arrive())

      expect(playlist(/Road trip/)).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getAllByRole('button', { name: /Road trip|Gym/ })).toHaveLength(2)
    })

    it('never shows the lists of somebody else', async () => {
      const first = render(<PlaylistChoice songId="my-song" />)
      await screen.findByRole('button', { name: /Road trip/ })
      first.unmount()

      act(() => useAuthStore.setState({ user: { _id: 'sana' } }))
      render(<PlaylistChoice songId="my-song" />)

      expect(screen.queryByRole('button', { name: /Road trip/ })).toBeNull()
      await act(async () => {})
    })
  })
})
