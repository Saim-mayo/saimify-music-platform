import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { usePlayerStore } from '@/store'
import { createMediaElement } from '@/store/mediaElement'
import { YouTubeMedia } from '@/store/youtubeMedia'
import { FakeAudio, nextTick } from '@/test/fakeAudio'
import usePlayAll from './usePlayAll'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const [one, two, three] = [1, 2, 3].map((n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` }))
const video = { _id: '688219d7e7af17ff2a2ee959', title: 'Video', source: 'youtube', youtubeId: 'dQw4w9WgXcQ' }
const from = { type: 'album', id: 'album', label: 'Album' }

// With the real player behind it: only that one knows whether the music is over.
describe('the play key of a list', () => {
  const { adapter } = apiClient.defaults
  const store = () => usePlayerStore.getState()
  const now = () => `${store().currentTrack?.title}${store().isPlaying ? '' : ', silent'}`
  // Longer than everything that is on its way.
  const then = (change) => act(async () => { change(); await nextTick(20) })
  const lock = (isLocked) => Object.defineProperty(document, 'hidden', { value: isLocked, configurable: true })
  const end = () => then(() => FakeAudio.all.find(({ paused }) => !paused).end())

  // What the server says to the question for a song.
  let allow

  // Somebody taps the song at this place of the list.
  const open = async (songs, place) => {
    const { result } = renderHook(() => usePlayAll(songs, from))
    await then(() => store().playTrack(songs[place], songs, place, from))
    return { press: () => then(() => result.current.play()) }
  }

  beforeEach(() => {
    allow = async () => {}
    apiClient.defaults.adapter = async (config) => {
      if (config.url.includes('/can-stream/')) await allow(config)
      return { data: { playCount: 1 }, status: 200, headers: {}, config }
    }
    FakeAudio.all = []
    store().registerAudioElement(createMediaElement(new FakeAudio(), new YouTubeMedia({ load: () => new Promise(() => {}) })))
  })

  afterEach(async () => {
    lock(false)
    await then(() => {
      store().resetPlayback()
      store().registerAudioElement(null)
    })
    apiClient.defaults.adapter = adapter
  })

  it('begins it again after its last song', async () => {
    const { press } = await open([one, two, three], 2)
    await end()
    expect(now()).toBe('Song 3, silent')

    await press()
    expect(now()).toBe('Song 1')
  })

  it('begins it again when the last song could not be played', async () => {
    allow = async (config) => {
      if (config.url.endsWith(three._id)) throw new AxiosError('failed', 'ERR', config, null, { status: 404, data: {} })
    }
    const { press } = await open([one, two, three], 1)
    await end()
    expect(now()).toBe('Song 3, silent')

    await press()
    expect(now()).toBe('Song 1')
  })

  it('begins it again when a locked phone has played it to the end', async () => {
    const { press } = await open([one, two, three], 2)
    lock(true)
    await end()
    lock(false)

    await press()
    expect(now()).toBe('Song 1')
  })

  it('goes on with the last song that is still on its way', async () => {
    allow = () => new Promise(() => {})
    const { press } = await open([one, two, three], 2)
    expect(now()).toBe('Song 3, silent')

    await press()
    expect(now()).toBe('Song 3')
  })

  it('goes on with a song that was tapped after the end and is still on its way', async () => {
    const { press } = await open([one, two, three], 2)
    await end()
    allow = () => new Promise(() => {})
    await then(() => store().playTrack(two, [one, two, three], 1, from))
    expect(now()).toBe('Song 2, silent')

    await press()
    expect(now()).toBe('Song 2')
  })

  it('goes on with the song to which somebody has gone back after the end', async () => {
    const { press } = await open([one, two, three], 2)
    await end()
    await then(() => store().skipPrevious())
    expect(now()).toBe('Song 2')
    await press()
    expect(now()).toBe('Song 2, silent')

    await press()
    expect(now()).toBe('Song 2')
  })

  it('goes on with the last song that was paused before its first second', async () => {
    const { press } = await open([one, two, three], 2)
    await press()
    expect(now()).toBe('Song 3, silent')

    await press()
    expect(now()).toBe('Song 3')
  })

  it('goes on with the last song that somebody has started once more', async () => {
    const { press } = await open([one, two, three], 2)
    await end()
    await then(() => store().togglePlay())
    await press()
    expect(now()).toBe('Song 3, silent')

    await press()
    expect(now()).toBe('Song 3')
  })

  it('goes on at the place to which somebody has jumped after the end', async () => {
    const { press } = await open([one, two, three], 2)
    await end()
    await then(() => store().seekTo(50))

    await press()
    expect(now()).toBe('Song 3')
    expect(store().progress).toBe(50)
  })

  it('goes on where a locked phone has stopped before a video', async () => {
    const { press } = await open([one, two, video], 1)
    lock(true)
    await end()
    lock(false)
    expect(now()).toBe('Song 2, silent')

    await press()
    expect(now()).toBe('Song 2')
  })
})
