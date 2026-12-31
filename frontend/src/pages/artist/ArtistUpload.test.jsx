import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { useAuthStore } from '@/store'
import ArtistUpload from './ArtistUpload'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const songs = Array.from({ length: 8 }, (_, n) => ({ _id: `song-${n + 1}`, title: `Song ${n + 1}`, visibility: 'public', playCount: n }))
const albums = [{ _id: 'album-1', title: 'First light', visibility: 'private', musics: [songs[0]] }]
const mp3 = new File(['music'], 'raat.mp3', { type: 'audio/mpeg' })
const picture = new File(['picture'], 'raat.png', { type: 'image/png' })

describe('Artist Studio', () => {
  const { adapter } = apiClient.defaults
  let answers
  let requests
  let messages
  const onToast = ({ detail }) => messages.push([detail.message, detail.tone])

  const server = async (config) => {
    const name = `${config.method.toUpperCase()} ${config.url}`
    if (config.method !== 'get') requests.push([name, config.data instanceof FormData ? Object.fromEntries(config.data) : config.data && JSON.parse(config.data)])
    config.onUploadProgress?.({ loaded: 45, total: 100 })
    const { status = 200, ...data } = await answers[name] || {}
    const response = { data, status, headers: {}, config }
    if (status >= 400) throw new AxiosError('failed', 'ERR', config, null, response)
    return response
  }

  const show = async (more = {}) => {
    answers = { 'GET /music/my-songs': { songs }, 'GET /music/my-albums': { albums }, ...more }
    render(<MemoryRouter><ArtistUpload /></MemoryRouter>)
    await act(async () => {})
  }

  const button = (name) => screen.queryByRole('button', { name })
  const sheet = (name) => screen.queryByRole('dialog', { name })
  const press = (name) => act(async () => { fireEvent.click(button(name)) })
  const write = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const choose = (label, file) => fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } })
  const rows = (title) => within(screen.getByRole('heading', { name: title }).closest('section')).queryAllByRole('listitem')

  beforeEach(() => {
    requests = []
    messages = []
    apiClient.defaults.adapter = server
    URL.createObjectURL = () => 'blob:cover'
    URL.revokeObjectURL = vi.fn()
    useAuthStore.setState({ user: { _id: 'artist-1', username: 'nadia' } })
    window.addEventListener('toast', onToast)
  })

  afterEach(() => {
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    delete URL.createObjectURL
    delete URL.revokeObjectURL
    act(() => useAuthStore.setState({ user: null }))
  })

  it('shows six songs first, all of them after a tap, and the albums', async () => {
    await show()

    expect(rows('Songs')).toHaveLength(6)
    expect(rows('Songs')[1]).toHaveTextContent('Song 2Public · 1 play')
    expect(rows('Albums')[0]).toHaveTextContent('First lightPrivate · 1 song')

    await press('Show all 8')
    expect(rows('Songs')).toHaveLength(8)
  })

  it('has one button when there is nothing yet', async () => {
    await show({ 'GET /music/my-songs': { songs: [] }, 'GET /music/my-albums': { albums: [] } })

    expect(screen.getByRole('heading', { name: 'No songs yet' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toEqual([button('Upload song')])
  })

  it('loads again after an error', async () => {
    await show({ 'GET /music/my-songs': { status: 500, message: 'The database sleeps.' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The database sleeps.')

    answers['GET /music/my-songs'] = { songs }
    await press('Retry')

    expect(screen.queryByRole('alert')).toBeNull()
    expect(rows('Songs')).toHaveLength(6)
  })

  describe('a new song', () => {
    const fill = () => {
      choose('Song file', mp3)
      choose('Cover (optional)', picture)
      write('Title', 'Raat')
      write('Genre (optional)', 'Sufi')
      write('Visibility', 'unlisted')
      fireEvent.click(screen.getByLabelText('Premium only'))
      fireEvent.click(screen.getByLabelText('Allow download'))
    }

    it('goes to the server with everything that was chosen', async () => {
      await show({ 'POST /music/upload': { message: 'Music created successfully' } })
      await press('Upload song')
      fill()
      expect(screen.getByText('raat.mp3')).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'The chosen cover' })).toHaveAttribute('src', 'blob:cover')

      await press('Upload')

      expect(requests).toEqual([['POST /music/upload', { title: 'Raat', genre: 'Sufi', visibility: 'unlisted', cover: picture, music: mp3, premiumOnly: 'true', allowDownload: 'false' }]])
      expect(messages).toEqual([['Song uploaded.', 'success']])
      expect(sheet('Upload a song')).toBeNull()
    })

    it('does not go without a file or a title', async () => {
      await show()
      await press('Upload song')
      await press('Upload')

      expect(requests).toEqual([])
      expect(screen.getByLabelText('Song file')).toBeInvalid()
      expect(screen.getByLabelText('Title')).toBeInvalid()
    })

    it('goes on when the form is closed, and says so on the page', async () => {
      let answer
      await show({ 'POST /music/upload': new Promise((resolve) => { answer = resolve }) })
      await press('Upload song')
      fill()
      await press('Upload')
      expect(screen.getByRole('progressbar', { name: 'Upload' })).toHaveValue(45)

      await press('Close')
      expect(button('Uploading 45 %')).toBeInTheDocument()

      await act(async () => answer({ status: 400, message: 'Only MP3 and WAV files are allowed.' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Only MP3 and WAV files are allowed.')

      // Nothing has to be typed again.
      await press('Open the form')
      expect(screen.getByLabelText('Title')).toHaveValue('Raat')
      expect(screen.getByText('raat.mp3')).toBeInTheDocument()
    })
  })

  it('keeps everything of a demo private, and says so instead of a choice', async () => {
    useAuthStore.setState({ user: { _id: 'demo-1', username: 'demo_1', isDemo: true } })
    const note = /only you can see it, and it is deleted with the demo account/
    await show({ 'GET /music/my-songs': { songs: [{ ...songs[0], visibility: 'private' }] }, 'POST /music/upload': {}, 'POST /music/album': {} })

    await press('Upload song')
    expect(screen.queryByLabelText('Visibility')).toBeNull()
    expect(screen.getByText(note)).toBeInTheDocument()
    choose('Song file', mp3)
    write('Title', 'Raat')
    await press('Upload')

    await press('New album')
    expect(screen.getByText(note)).toBeInTheDocument()
    write('Title', 'Demos')
    fireEvent.click(screen.getByLabelText('Song 1'))
    await press('Create with 1 song')

    fireEvent.click(within(rows('Songs')[0]).getByRole('button'))
    expect(screen.getByText(note)).toBeInTheDocument()
    await press('Save')

    expect(requests.map(([name, { visibility }]) => [name, visibility])).toEqual([
      ['POST /music/upload', 'private'],
      ['POST /music/album', 'private'],
      ['PATCH /music/song-1', 'private'],
    ])
  })

  it('makes an album out of the chosen songs', async () => {
    await show({ 'POST /music/album': { message: 'Album created successfully' } })
    await press('New album')
    expect(button('Choose the songs')).toBeDisabled()

    write('Title', 'Demos')
    fireEvent.click(screen.getByLabelText('Song 3'))
    fireEvent.click(screen.getByLabelText('Song 1'))
    fireEvent.click(screen.getByLabelText('Song 2'))
    fireEvent.click(screen.getByLabelText('Song 2'))
    await press('Create with 2 songs')

    expect(requests).toEqual([['POST /music/album', { title: 'Demos', visibility: 'public', musics: '["song-3","song-1"]' }]])
    expect(messages).toEqual([['Album created.', 'success']])

    // The next album starts empty.
    await press('New album')
    expect(screen.getByLabelText('Title')).toHaveValue('')
  })

  it('changes the title and who can see a song', async () => {
    await show()
    fireEvent.click(within(rows('Songs')[0]).getByRole('button'))
    write('Title', 'Subah')
    write('Visibility', 'private')
    expect(screen.getByText('Only you can see it.')).toBeInTheDocument()
    await press('Save')

    expect(requests).toEqual([['PATCH /music/song-1', { title: 'Subah', visibility: 'private' }]])
    expect(messages).toEqual([['Song saved.', 'success']])
    expect(sheet('Edit song')).toBeNull()
  })

  it('asks before it deletes, and says why it did not work', async () => {
    await show({ 'DELETE /music/albums/album-1': { status: 403, message: 'Not allowed to delete this album' } })
    fireEvent.click(within(rows('Albums')[0]).getByRole('button'))
    await press('Delete album')
    expect(sheet('Delete “First light”?')).toBeInTheDocument()
    expect(requests).toEqual([])

    await press('Delete')
    expect(screen.getByRole('alert')).toHaveTextContent('Not allowed to delete this album')

    answers['DELETE /music/albums/album-1'] = {}
    await press('Delete')
    expect(messages).toEqual([['Album deleted.', 'success']])
    expect(sheet('Delete “First light”?')).toBeNull()
  })

  it('still deletes when somebody closes the sheet too early', async () => {
    let answer
    await show({ 'DELETE /music/song-1': new Promise((resolve) => { answer = resolve }) })
    fireEvent.click(within(rows('Songs')[0]).getByRole('button'))
    await press('Delete song')
    await press('Delete')
    await press('Close')
    await act(async () => answer({}))

    expect(messages).toEqual([['Song deleted.', 'success']])
  })
})
