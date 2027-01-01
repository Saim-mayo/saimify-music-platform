import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { apiClient } from '@/api'
import Player from '@/components/player/Player'
import { SongRow } from '@/components/song'
import { normalizeTrack } from '@/domain/media'
import { usePlayerStore } from '@/store'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const songs = ['one', 'two', 'three', 'four'].map((name) => ({ _id: name, title: `Song ${name}` }))

describe('the second tap of a double one', () => {
  const { adapter } = apiClient.defaults
  const player = () => usePlayerStore.getState()
  const button = (name) => screen.getByRole('button', { name })
  const row = (name) => within(screen.getByRole('main')).getByRole('button', { name: `Play Song ${name} by Unknown artist` })

  // A browser writes down when and where the finger touched the screen, jsdom does not.
  const touch = (type, element, { x = 100, y = 400, detail = 1 }) => {
    const place = { clientX: x, clientY: y }
    const isTouch = type.startsWith('touch')
    const event = createEvent[type](element, isTouch ? {} : { ...place, detail })
    Object.defineProperty(event, 'timeStamp', { value: performance.now() })
    if (isTouch) Object.defineProperty(event, 'changedTouches', { value: [place] })
    fireEvent(element, event)
    return event
  }

  // after: the time since the tap before. work: how long the phone needs until its next picture shows what the tap has
  // changed.
  let pictures
  const showPicture = () => act(async () => {
    pictures.splice(0).forEach((draw) => draw())
    await new Promise((seen) => { setTimeout(seen) })
  })
  const tap = async (element, { after = 1000, work = 0, ...place } = {}) => {
    vi.advanceTimersByTime(after)
    let event
    await act(async () => {
      event = { press: touch('mouseDown', element, place), click: touch('click', element, place) }
    })
    vi.advanceTimersByTime(work)
    await showPicture()
    return event
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] })
    pictures = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((draw) => pictures.push(draw))
    apiClient.defaults.adapter = async (config) => ({ data: {}, status: 200, headers: {}, config })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    render(<MemoryRouter><Player /><main>{songs.map((song) => <SongRow key={song._id} song={song} songs={songs} />)}</main></MemoryRouter>)
  })

  afterEach(() => {
    act(() => player().resetPlayback())
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  // It stands first here: after another test there was a tap already.
  it('is not the first one in the corner of a page that has just opened', async () => {
    await tap(row('one'), { x: 5, y: 5, after: 0 })

    expect(player().currentTrack.title).toBe('Song one')
  })

  it('hits what has come under the finger with the player, so it does nothing', async () => {
    await tap(row('one'))
    await tap(button('Stop playback'), { x: 104, y: 395, after: 250 })

    expect(player().isStageOpen).toBe(true)
    expect(player().currentTrack.title).toBe('Song one')
  })

  // The link of the player would load the whole app again, and the music would be gone.
  it('follows no link there and moves no slider', async () => {
    await tap(row('one'))
    const link = await tap(screen.getByRole('link', { name: /^Song one/ }), { after: 150 })
    const volume = await tap(screen.getByRole('slider', { name: 'Volume' }), { after: 150 })

    expect(link.click.defaultPrevented).toBe(true)
    expect(volume.press.defaultPrevented).toBe(true)

    const later = await tap(screen.getByRole('slider', { name: 'Volume' }))
    expect(later.press.defaultPrevented).toBe(false)
  })

  // A slider jumps when the finger comes down. The click comes much later.
  it('moves no slider with a finger either, and the song does not jump', async () => {
    const press = async (after) => {
      vi.advanceTimersByTime(after)
      const line = screen.getByRole('slider', { name: 'Seek' })
      const place = { x: 104, y: 395 }
      await act(async () => touch('pointerDown', line, place))
      const { defaultPrevented } = touch('touchStart', line, place)
      // What a browser does now, when nobody has said no.
      if (!defaultPrevented) await act(async () => fireEvent.change(line, { target: { value: '90' } }))
      await act(async () => touch('pointerUp', line, place))
    }
    await tap(row('one'))
    const seekTo = vi.fn()
    const { seekTo: realSeekTo } = player()
    onTestFinished(() => usePlayerStore.setState({ seekTo: realSeekTo }))
    act(() => usePlayerStore.setState({ duration: 200, seekTo }))

    await press(200)
    expect(seekTo).not.toHaveBeenCalled()

    await press(600)
    expect(seekTo).toHaveBeenCalledExactlyOnceWith(90)
  })

  it('and on a slow phone, which shows the player much later', async () => {
    await tap(row('one'), { work: 400 })
    await tap(button('Stop playback'), { after: 250 })

    expect(player().currentTrack.title).toBe('Song one')
  })

  it('does not stop a song that was chosen with a double click while another one plays', async () => {
    await tap(row('one'))
    await tap(row('two'), { y: 500 })
    await tap(button('Pause Song two by Unknown artist'), { y: 500, after: 250, detail: 2 })

    expect(player().currentTrack.title).toBe('Song two')
    expect(player().isPlaying).toBe(true)
  })

  it('does nothing either when the player has just gone away', async () => {
    await tap(row('one'))
    await tap(button('Stop playback'), { y: 200 })
    await tap(row('three'), { y: 200, after: 250 })

    expect(player().isStageOpen).toBe(false)
  })

  it('or when a song that only waited in the small bar goes on', async () => {
    act(() => usePlayerStore.setState({ currentTrack: normalizeTrack(songs[0]), queue: songs.map(normalizeTrack) }))
    await tap(screen.getAllByRole('button', { name: 'Play track' })[0], { y: 700 })
    await tap(row('four'), { y: 700, after: 250 })

    expect(player().currentTrack.title).toBe('Song one')
  })

  it('or when the small bar was closed', async () => {
    act(() => usePlayerStore.setState({ currentTrack: normalizeTrack(songs[0]), queue: songs.map(normalizeTrack) }))
    await tap(button('Close player'), { y: 700 })
    await tap(row('four'), { y: 700, after: 250 })

    expect(player().currentTrack).toBeNull()
  })

  it('or when the next song needs less room than the video before it, so the page moves up', async () => {
    const video = { ...songs[0], source: 'youtube', youtubeId: 'video-id-01' }
    await act(async () => { player().playTrack(video, [video, songs[1], songs[2]]) })
    await showPicture()
    await tap(button('Next track'), { y: 300 })
    await tap(row('four'), { y: 300, after: 250 })

    expect(player().currentTrack.title).toBe('Song two')
    expect(player().queue).toHaveLength(3)
  })

  it.each([
    ['in another place', { y: 480, after: 250 }],
    ['a moment later', { after: 600 }],
    ['without a finger, by the Enter key', { after: 250, detail: 0 }],
  ])('is a new wish %s', async (name, how) => {
    await tap(row('one'))
    await tap(row('two'), how)

    expect(player().currentTrack.title).toBe('Song two')
  })

  it('skips one more song on the key for the next one', async () => {
    await tap(row('one'))
    await tap(button('Next track'), { y: 300 })
    await tap(button('Next track'), { y: 300, after: 150 })

    expect(player().currentTrack.title).toBe('Song three')
  })
})
