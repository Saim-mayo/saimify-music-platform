import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { FakeAudio, nextTick } from '@/test/fakeAudio'
import { createMediaElement } from './mediaElement'
import { usePlayerStore } from './playerStore'
import { YouTubeMedia } from './youtubeMedia'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` })
const video = (n) => ({ ...song(n), title: `Video ${n}`, source: 'youtube', youtubeId: `video-id-0${n}` })

// The screen changes at once, the server a moment later. In between everything can happen.
describe('the queue', () => {
  const { adapter } = apiClient.defaults
  const store = () => usePlayerStore.getState()
  const titles = () => store().queue.map(({ title }) => title)
  const heard = () => FakeAudio.all.filter(({ src, paused }) => src && !paused)
  let first
  let requests
  let held
  let saved // what the server has

  const play = async (queue, index = 0) => {
    store().playTrack(queue[index], queue, index)
    await vi.waitFor(() => expect(store().isPlaying).toBe(true))
    await nextTick(5)
  }
  // The answer of this address has to wait until the returned function is called.
  const hold = (url) => {
    const { promise, resolve } = Promise.withResolvers()
    held[url] = promise
    return () => { delete held[url]; resolve() }
  }

  beforeEach(() => {
    requests = []
    held = {}
    saved = []
    apiClient.defaults.adapter = async (config) => {
      requests.push(config.url)
      await held[config.url]
      const { queue, songId } = config.data ? JSON.parse(config.data) : {}
      if (config.url === '/queue/set') saved = queue.map((id) => song(id.slice(-1)))
      if (config.url === '/queue/add') saved = [...saved, song(songId.slice(-1))]
      if (config.url === '/queue/clear') saved = []
      return { data: { playCount: 1, queue: saved }, status: 200, headers: {}, config }
    }
    FakeAudio.all = []
    store().registerAudioElement(createMediaElement(new FakeAudio(), new YouTubeMedia({ load: () => new Promise(() => {}) })))
    ;[first] = FakeAudio.all
  })

  afterEach(async () => {
    store().resetPlayback()
    store().registerAudioElement(null)
    usePlayerStore.setState({ repeatEnabled: false, shuffleEnabled: false })
    await nextTick(5)
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  it('goes on with the song that plays, when the same song is chosen from another list', async () => {
    await play([song(1), song(7)])
    first.playedTo(40)

    store().playTrack(song(1), [song(1), song(2)], 0, { id: 'album' })
    // Not even for a moment: the page would pause the song.
    expect(store()).toMatchObject({ isPlaying: true, progress: 40 })
    await nextTick(5)

    expect(first).toMatchObject({ paused: false, currentTime: 40 })
    expect(titles()).toEqual(['Song 1', 'Song 2'])
  })

  it('draws a video as often as any other song, when it is shuffled', async () => {
    const queue = [song(1), song(2), video(3), video(4), video(5)]
    usePlayerStore.setState({ shuffleEnabled: true })
    // The first draw is the last song, all later ones the first.
    const draws = [0.99]
    vi.spyOn(Math, 'random').mockImplementation(() => draws.shift() ?? 0)
    await play(queue)

    for (let seconds = 81; seconds < 100; seconds += 1) first.playedTo(seconds)
    first.end()
    await nextTick(5)

    expect(store().currentTrack.title).toBe('Video 5')
  })

  it('starts the song again on a locked phone, when only videos stand before it', async ({ onTestFinished }) => {
    await play([video(1), song(2)], 1)
    first.playedTo(40)
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    onTestFinished(() => { delete document.hidden })

    await store().skipPrevious()

    expect(store().currentTrack.title).toBe('Song 2')
    expect(first).toMatchObject({ paused: false, currentTime: 0 })
  })

  it('stays silent when somebody presses pause before the server has allowed the next song', async () => {
    await play([song(1), song(2)])
    const answer = hold(`/music/can-stream/${song(2)._id}`)
    store().skipNext()
    await nextTick(5)
    expect(store().isPlaying).toBe(true)

    store().togglePlay()
    expect(store().isPlaying).toBe(false)
    answer()
    await nextTick(10)
    expect(heard()).toEqual([])
    expect(store()).toMatchObject({ isPlaying: false, currentTrack: song(2) })

    store().togglePlay()
    await vi.waitFor(() => expect(heard().map(({ src }) => src)).toEqual([store().currentTrack.streamUrl]))
  })

  it('starts the next song at its beginning, when the paused one is taken out', async () => {
    await play([song(1), song(2)])
    first.playedTo(40)
    store().togglePlay()
    await nextTick(5)

    await store().removeFromQueue(song(1)._id)
    store().togglePlay()

    await vi.waitFor(() => expect(first).toMatchObject({ paused: false, currentTime: 0 }))
    expect(store().currentTrack.title).toBe('Song 2')
  })

  it('loses two songs that are taken out quickly, and the server too', async () => {
    await play([song(1), song(2), song(3), song(4)])
    const answer = hold('/queue/set')

    store().removeFromQueue(song(2)._id)
    store().removeFromQueue(song(3)._id)
    expect(titles()).toEqual(['Song 1', 'Song 4'])

    answer()
    await nextTick(20)
    expect(saved.map(({ title }) => title)).toEqual(['Song 1', 'Song 4'])
  })

  it('shows the song that is heard, when the next one starts while one is taken out', async () => {
    await play([song(1), song(2), song(3)])
    const answer = hold('/queue/set')
    const removal = store().removeFromQueue(song(3)._id)

    await store().skipNext()
    answer()
    await removal
    await nextTick(20)

    expect(store().currentTrack.title).toBe('Song 2')
    expect(heard().map(({ src }) => src)).toEqual([store().currentTrack.streamUrl])
  })

  it('keeps the song that is tapped right after the player was closed', async () => {
    await play([song(1), song(2)])
    const answer = hold('/queue/clear')

    store().clearPlaybackQueue()
    store().playTrack(song(5), [song(5), song(6)], 0)
    answer()
    await nextTick(20)

    expect(store().currentTrack.title).toBe('Song 5')
    expect(saved.map(({ title }) => title)).toEqual(['Song 5', 'Song 6'])
  })

  it('gets a new song after the one that plays, also when another list has started meanwhile', async () => {
    await play([song(1), song(2)])
    const answer = hold('/queue/add')
    const adding = store().enqueueTrack(song(9)._id)

    store().playTrack(song(5), [song(5), song(6)], 0)
    answer()
    await adding
    await nextTick(20)

    expect(titles()).toEqual(['Song 5', 'Song 9', 'Song 6'])
    expect(saved.map(({ title }) => title)).toEqual(['Song 5', 'Song 9', 'Song 6'])
  })

  // The queue is often the list of all known songs. At its end nobody would ever hear what was added.
  it.each([
    ['is new', 9, ['Song 3', 'Song 9', 'Song 4', 'Song 5']],
    ['stands far behind', 5, ['Song 3', 'Song 5', 'Song 4']],
    ['has played already', 1, ['Song 3', 'Song 1', 'Song 4', 'Song 5']],
  ])('plays a song next that %s', async (name, number, coming) => {
    await play([song(1), song(2), song(3), song(4), song(5)], 2)
    first.playedTo(40)

    await store().enqueueTrack(song(number)._id)

    expect(titles().slice(store().currentIndex)).toEqual(coming)
    expect(store()).toMatchObject({ currentTrack: { title: 'Song 3' }, progress: 40 })
    expect(first).toMatchObject({ paused: false, currentTime: 40 })
    await store().skipNext()
    expect(store().currentTrack.title).toBe(coming[1])
  })

  it('keeps the order of the songs that were added', async () => {
    await play([song(1), song(2)])

    await store().enqueueTrack(song(9)._id)
    await store().enqueueTrack(song(8)._id)
    await store().skipNext()
    await store().enqueueTrack(song(7)._id)

    expect(titles()).toEqual(['Song 1', 'Song 9', 'Song 8', 'Song 7', 'Song 2'])
  })

  it('plays what was added before shuffle draws, also after a tap in the queue', async () => {
    usePlayerStore.setState({ shuffleEnabled: true })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    await play([song(1), song(2), song(3), song(4), song(5)])
    await store().enqueueTrack(song(5)._id)
    await store().enqueueTrack(song(4)._id)

    const { queue } = store()
    store().playTrack(song(3), queue, titles().indexOf('Song 3'))
    const heardNext = []
    for (let step = 0; step < 3; step += 1) {
      await store().skipNext()
      heardNext.push(store().currentTrack.title)
    }

    expect(heardNext).toEqual(['Song 5', 'Song 4', 'Song 2'])
  })

  it('forgets what was added when another list starts', async () => {
    usePlayerStore.setState({ shuffleEnabled: true })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    await play([song(1), song(2), song(3)])
    await store().enqueueTrack(song(3)._id)

    await play([song(6), song(2), song(3)])
    await store().skipNext()

    expect(store().currentTrack.title).toBe('Song 2')
  })

  it('does not get the same song twice', async () => {
    await play([song(1), song(2)])

    await store().enqueueTrack(song(2)._id)

    expect(titles()).toEqual(['Song 1', 'Song 2'])
  })

  describe('and a jump that is not finished yet', () => {
    // A browser needs a moment to find the place, and only says "seeked" then.
    it('does not move the song that is chosen meanwhile', async () => {
      await play([song(1), song(2)])

      store().seekTo(70)
      store().playTrack(song(2), [song(1), song(2)], 1)
      await nextTick(5)
      first.emit('canplay')

      expect(first).toMatchObject({ src: store().currentTrack.streamUrl, currentTime: 0 })
    })

    it('does not stop the time line of the next song', async () => {
      await play([song(1), song(2), song(3)])
      first.playedTo(85)

      store().skipBy(-10)
      await store().skipNext()
      await nextTick(5)
      heard()[0].playedTo(12)

      expect(store()).toMatchObject({ currentTrack: { title: 'Song 2' }, progress: 12 })
    })
  })
})
