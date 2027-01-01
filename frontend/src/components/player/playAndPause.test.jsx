import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { usePlayerStore } from '@/store'
import { FakeAudio, nextTick } from '@/test/fakeAudio'
import Player from './Player'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))
// The real player with an element that tells of its changes a moment later, as a browser does.
vi.mock('@/store/mediaElement', async (importOriginal) => {
  const real = await importOriginal()
  const made = new WeakMap()
  return {
    ...real,
    getMediaElement: (element) => {
      if (!made.has(element)) made.set(element, real.createMediaElement(new FakeAudio()))
      return made.get(element)
    },
  }
})

// The page follows the store, and the store follows the element. When one of them believed old news, each answered
// the other with the opposite command: play, pause, play, pause, without an end and without a sound.
describe('play and pause', () => {
  const { adapter } = apiClient.defaults
  const player = () => usePlayerStore.getState()
  const online = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` })
  let turns
  let stop

  const heard = () => FakeAudio.all.filter(({ src, paused }) => src && !paused).map(({ src }) => src)

  const start = async (queue) => {
    render(<MemoryRouter><Player /></MemoryRouter>)
    player().playTrack(queue[0], queue, 0)
    await vi.waitFor(() => expect(player().isPlaying).toBe(true))
    await nextTick(30)
    turns = []
    stop = usePlayerStore.subscribe((now, before) => { if (now.isPlaying !== before.isPlaying) turns.push(now.isPlaying) })
  }

  beforeEach(() => {
    // Inside of act() React waits with its effects. Here they have to run in the middle of the events.
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
    FakeAudio.all = []
    apiClient.defaults.adapter = async (config) => ({ data: { playCount: 1, queue: [] }, status: 200, headers: {}, config })
  })

  afterEach(async () => {
    stop()
    player().resetPlayback()
    await nextTick(10)
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    apiClient.defaults.adapter = adapter
  })

  it('agree after a tap on the next song in the last seconds of this one', async () => {
    const queue = [online(1), online(2)]
    await start(queue)
    FakeAudio.all[0].playedTo(85) // the next one is loaded now

    player().playTrack(queue[1], queue, 1)
    await nextTick(200)

    expect(player().currentTrack.title).toBe('Song 2')
    expect(player().isPlaying).toBe(true)
    expect(heard()).toEqual([player().currentTrack.streamUrl])
    expect(turns.length).toBeLessThanOrEqual(2)
  })

  it('agree when "paused" is told after the song plays again already', async () => {
    await start([online(1), online(2)])
    const [first] = FakeAudio.all

    first.pause()
    first.play()
    await nextTick(200)

    expect(turns).toEqual([])
    expect(first.paused).toBe(false)
  })
})
