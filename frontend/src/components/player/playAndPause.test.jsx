import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { usePlayerStore } from '@/store'
import { youtubeMedia } from '@/store/youtubeMedia'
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
  const video = { _id: '688219d7e7af17ff2a2ee95a', title: 'A video', source: 'youtube', youtubeId: 'hQFzHVVpe6o' }
  const file = { _id: 'local:1', source: 'local', title: 'A file', artistName: 'Your file', file: { id: 1 }, fileUrl: 'blob:http://localhost/1' }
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

  it.each([
    ['a tap on the next song in the last seconds of this one', [online(1), online(2)], async (queue) => {
      FakeAudio.all[0].playedTo(85) // the next one is loaded now
      player().playTrack(queue[1], queue, 1)
    }],
    ['a tap on a file of this device while a video plays', [video, file], async (queue) => { player().playTrack(queue[1], queue, 1) }],
    ['"next" from a video to a file', [video, file], async () => { await player().skipNext() }],
    ['a video that is taken out of the queue, with a file after it', [video, file], async () => { await player().removeFromQueue(video._id) }],
    ['a link that is refused while the song still loads, and a new one that works', [online(1), online(2)], async (queue) => {
      const [element] = FakeAudio.all
      vi.spyOn(element, 'play').mockImplementationOnce(function wait() {
        this.paused = false
        return this.interrupted()
      })
      player().playTrack(queue[1], queue, 1)
      await nextTick(20)
      element.error = { code: 2 }
      element.emit('error')
    }],
  ])('agree after %s', async (what, queue, act) => {
    await start(queue)

    act(queue)
    await nextTick(200)

    expect(player().currentTrack.title).toBe(queue[1].title)
    expect(player().isPlaying).toBe(true)
    expect(heard()).toEqual([player().currentTrack.streamUrl])
    expect(youtubeMedia.paused).toBe(true)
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
