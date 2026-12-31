import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { createMediaElement } from './mediaElement'
import { usePlayerStore } from './playerStore'
import { YouTubeMedia } from './youtubeMedia'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const song = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` })
const video = (n) => ({ ...song(n), source: 'youtube', youtubeId: `video-id-0${n}` })
const urlOf = (track) => `/api/music/stream/${track._id}`

const nextTick = () => new Promise((resolve) => setTimeout(resolve))

// An <audio> element that does what browsers do, without a sound. Time only moves when a test says so.
class FakeAudio extends EventTarget {
  static all = []

  src = ''
  currentTime = 0
  duration = NaN
  paused = true
  readyState = 0
  error = null
  volume = 1
  muted = false
  isRefused = false
  loads = 0

  constructor() {
    super()
    FakeAudio.all.push(this)
  }

  cloneNode() { return new FakeAudio() }
  emit(type) { this.dispatchEvent(new Event(type)) }

  removeAttribute(name) { if (name === 'src') this.src = '' }

  load() {
    this.loads += 1
    this.error = null
    this.currentTime = 0
    this.paused = true
    this.readyState = this.src ? 4 : 0
    this.duration = this.src ? 100 : NaN
  }

  async play() {
    if (this.isRefused) throw Object.assign(new Error('no tap'), { name: 'NotAllowedError' })
    this.paused = false
    await nextTick()
    this.emit('play')
    if (this.readyState >= 3) this.emit('playing')
  }

  pause() {
    if (this.paused) return
    this.paused = true
    setTimeout(() => this.emit('pause'))
  }

  // The song has played until here.
  playedTo(seconds) {
    this.currentTime = seconds
    this.emit('timeupdate')
  }

  // What a browser does at the end of a song.
  end() {
    this.currentTime = this.duration
    this.paused = true
    this.emit('pause')
    this.emit('ended')
  }
}

describe('music while nobody looks', () => {
  const { adapter } = apiClient.defaults
  const store = () => usePlayerStore.getState()
  let first
  let second
  let youtube
  let requests
  let refusal

  const setAway = (isAway) => {
    Object.defineProperty(document, 'hidden', { value: isAway, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  // The player of YouTube has come and has the video.
  const startVideo = () => {
    const player = { pauseVideo: vi.fn(), playVideo() {}, stopVideo() {}, getDuration: () => 200, getCurrentTime: () => 5 }
    Object.assign(youtube, { isReady: true, loadedId: youtube.videoId, player })
    return player
  }
  const asked = (part) => requests.filter((url) => url.includes(part))
  const isHeard = (element) => Boolean(element.src) && !element.paused

  const play = async (queue, index = 0) => {
    store().playTrack(queue[index], queue, index)
    await vi.waitFor(() => expect(store().isPlaying).toBe(true))
    await nextTick()
    requests.length = 0
  }

  beforeEach(() => {
    requests = []
    refusal = ''
    apiClient.defaults.adapter = async (config) => {
      requests.push(config.url)
      if (refusal && config.url.includes('can-stream')) throw new Error(refusal)
      return { data: { playCount: 1 }, status: 200, headers: {}, config }
    }
    FakeAudio.all = []
    youtube = new YouTubeMedia({ load: () => new Promise(() => {}) })
    const media = createMediaElement(new FakeAudio(), youtube)
    ;[first, second] = FakeAudio.all
    store().registerAudioElement(media)
  })

  afterEach(async () => {
    setAway(false)
    store().resetPlayback()
    store().registerAudioElement(null)
    usePlayerStore.setState({ repeatEnabled: false, shuffleEnabled: false })
    await nextTick()
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  describe('the next song', () => {
    it('waits in the second element for the end of the first', async () => {
      await play([song(1), song(2)])

      first.playedTo(79)
      expect(second.src).toBe('')

      first.playedTo(81)
      expect(second.src).toBe(urlOf(song(2)))
      expect(isHeard(second)).toBe(false)
      expect(store().currentTrack.title).toBe('Song 1')
    })

    it('is loaded only once', async () => {
      await play([song(1), song(2)])
      const before = second.loads

      for (const seconds of [81, 85, 90, 99]) first.playedTo(seconds)

      expect(second.loads - before).toBe(1)
    })

    it('starts on a locked phone before the last notes are over, so it is never silent', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)
      const states = []
      const stopWatching = usePlayerStore.subscribe((state) => states.push(state.isPlaying))

      first.playedTo(99.7)

      // Both at the same moment, without waiting for anything.
      expect(isHeard(first)).toBe(true)
      expect(isHeard(second)).toBe(true)
      expect(store().currentTrack.title).toBe('Song 2')

      first.end()
      await nextTick()
      expect(first.src).toBe('')
      expect(isHeard(second)).toBe(true)
      expect(store()).toMatchObject({ isPlaying: true, currentIndex: 1 })
      expect(asked('can-stream')).toEqual([])
      // Not "paused" for a moment: the phone would put the player away.
      expect(states).not.toContain(false)
      stopWatching()
    })

    it('waits for the last note while somebody listens in front of the page', async () => {
      await play([song(1), song(2)])
      first.playedTo(81)
      first.playedTo(99.7)
      expect(store().currentTrack.title).toBe('Song 1')

      first.end()

      expect(store().currentTrack.title).toBe('Song 2')
      expect(isHeard(second)).toBe(true)
      expect(asked('can-stream')).toEqual([])
    })

    it('does not start early when it is not loaded yet', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)
      second.readyState = 1

      first.playedTo(99.7)
      expect(store().currentTrack.title).toBe('Song 1')

      first.end()
      expect(store().currentTrack.title).toBe('Song 2')
      expect(isHeard(second)).toBe(true)
    })

    it('does not start early when its file is broken', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)
      second.error = { code: 2 }

      first.playedTo(99.7)

      expect(store().currentTrack.title).toBe('Song 1')
      expect(isHeard(first)).toBe(true)
    })

    it('goes on with the first element after the second', async () => {
      await play([song(1), song(2), song(3)])
      setAway(true)
      first.playedTo(81)
      first.playedTo(99.7)
      first.end()
      await nextTick()

      second.playedTo(81)
      expect(first.src).toBe(urlOf(song(3)))
      second.playedTo(99.7)
      second.end()

      expect(store().currentTrack.title).toBe('Song 3')
      expect(isHeard(first)).toBe(true)
    })

    it('lets the last notes sound, also when it is so short that its own end is near', async () => {
      await play([song(1), song(2), song(3)])
      setAway(true)
      first.playedTo(81)
      first.playedTo(99.7)

      second.duration = 5
      second.playedTo(0.2)
      expect(first.src).toBe(urlOf(song(1)))
      expect(isHeard(first)).toBe(true)

      first.end()
      second.playedTo(0.5)
      expect(first.src).toBe(urlOf(song(3)))
    })

    it('counts as one play', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)
      expect(asked('/play/')).toEqual([])

      first.playedTo(99.7)
      first.end()
      await nextTick()
      await nextTick()

      expect(asked('/play/')).toEqual([expect.stringContaining(song(2)._id)])
    })

    it('is the one that was put there last', async () => {
      await play([song(1), song(2), song(3)])
      first.playedTo(81)

      await store().removeFromQueue(song(2)._id)
      first.playedTo(82)

      expect(second.src).toBe(urlOf(song(3)))
    })

    it('stays the one that shuffle has chosen', async () => {
      const queue = [1, 2, 3, 4, 5, 6, 7, 8].map(song)
      await play(queue)
      usePlayerStore.setState({ shuffleEnabled: true })
      setAway(true)
      first.playedTo(81)
      const chosen = second.src

      for (let seconds = 82; seconds < 99; seconds += 1) first.playedTo(seconds)
      expect(second.src).toBe(chosen)
      first.playedTo(99.7)

      expect(urlOf(store().currentTrack)).toBe(chosen)
    })

    it('is the same song again when it repeats', async () => {
      await play([song(1), song(2)])
      usePlayerStore.setState({ repeatEnabled: true })
      setAway(true)
      first.playedTo(81)
      expect(second.src).toBe(urlOf(song(1)))
      first.playedTo(99.7)
      // Not false for a moment: the page would pause the new element.
      expect(store().isPlaying).toBe(true)
      first.end()
      await nextTick()

      expect(isHeard(second)).toBe(true)
      expect(store()).toMatchObject({ isPlaying: true, currentIndex: 0 })
      expect(asked('/play/')).toHaveLength(1)
    })

    it('starts at once when somebody taps on next', async () => {
      await play([song(1), song(2)])
      first.playedTo(85)

      store().skipNext()

      expect(isHeard(second)).toBe(true)
      expect(first.src).toBe('')
      expect(second.currentTime).toBe(0)
      expect(asked('can-stream')).toEqual([])
      await nextTick()
      expect(asked('/play/')).toEqual([expect.stringContaining(song(2)._id)])
    })

    it('is forgotten when somebody chooses another one', async () => {
      const queue = [song(1), song(2), song(3)]
      await play(queue)
      first.playedTo(85)

      await play(queue, 2)

      expect(second.src).toBe('')
      expect(first.src).toBe(urlOf(song(3)))
    })

    it('is forgotten on a locked phone too, when the key goes back', async () => {
      await play([song(1), song(2), song(3)], 1)
      setAway(true)
      first.playedTo(85)
      expect(second.src).toBe(urlOf(song(3)))

      await store().skipPrevious()

      expect(second.src).toBe('')
      expect(first.src).toBe(urlOf(song(1)))
    })

    it('does not come after a pause in the last seconds', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)

      store().togglePlay()
      first.playedTo(99.8)
      await nextTick()

      expect(store()).toMatchObject({ isPlaying: false, currentIndex: 0 })
      expect(isHeard(second)).toBe(false)
    })

    it('goes on in the middle of the song after such a pause, also when it repeats', async () => {
      await play([song(1)])
      usePlayerStore.setState({ repeatEnabled: true })
      first.playedTo(85)
      store().togglePlay()
      await nextTick()

      store().togglePlay()
      await nextTick()

      expect(isHeard(first)).toBe(true)
      expect(first.currentTime).toBe(85)
      expect(asked('can-stream')).toEqual([])
    })

    it('does not come after the last song', async () => {
      await play([song(1), song(2)], 1)
      setAway(true)
      first.playedTo(99.7)
      first.end()
      await nextTick()

      expect(second.src).toBe('')
      expect(store()).toMatchObject({ isPlaying: false, currentIndex: 1 })
    })
  })

  describe('a song that may not be played', () => {
    it('is asked for once and not again and again', async () => {
      const queue = [1, 2, 3, 4, 5, 6, 7, 8].map(song)
      await play(queue)
      usePlayerStore.setState({ shuffleEnabled: true })
      const before = second.loads
      first.playedTo(81)
      second.error = { code: 4 }

      for (let seconds = 82; seconds < 99; seconds += 1) first.playedTo(seconds)

      expect(second.loads - before).toBe(1)
    })

    it('says why, instead of a silent player', async () => {
      const toasts = []
      const onToast = (event) => toasts.push(event.detail.message)
      window.addEventListener('toast', onToast)
      await play([song(1), song(2)])
      first.playedTo(81)
      second.error = { code: 4 }
      refusal = 'Daily limit reached'

      first.end()
      await vi.waitFor(() => expect(toasts).toEqual(['Daily limit reached']))

      expect(store().isPlaying).toBe(false)
      // The broken file is gone, or the page would try to play it.
      expect(second.src).toBe('')
      window.removeEventListener('toast', onToast)
    })

    it('says why on a locked phone too, after the file was refused', async () => {
      const toasts = []
      const onToast = (event) => toasts.push(event.detail.message)
      window.addEventListener('toast', onToast)
      await play([song(1), song(2)])
      setAway(true)
      first.end()
      await nextTick()
      refusal = 'Daily limit reached'

      first.error = { code: 4 }
      first.emit('error')
      await vi.waitFor(() => expect(toasts).toEqual(['Daily limit reached']))

      expect(store().isPlaying).toBe(false)
      window.removeEventListener('toast', onToast)
    })
  })

  describe('without a second element that plays', () => {
    it('takes the first one again when the phone refuses the second', async () => {
      await play([song(1), song(2)])
      setAway(true)
      first.playedTo(81)
      second.isRefused = true

      first.playedTo(99.7)
      await vi.waitFor(() => expect(first.src).toBe(urlOf(song(2))))
      await nextTick()

      expect(isHeard(first)).toBe(true)
      expect(second.src).toBe('')
      expect(store()).toMatchObject({ isPlaying: true, currentIndex: 1 })
    })

    it('does so also when the page and the player ask at the same time', async () => {
      await play([song(1), song(2)])
      first.playedTo(81)
      second.isRefused = true
      const media = store().audioElement

      first.end()
      await expect(media.play()).resolves.toBeUndefined()
      await vi.waitFor(() => expect(isHeard(first)).toBe(true))
      await nextTick()

      expect(first.src).toBe(urlOf(song(2)))
      expect(store().isPlaying).toBe(true)
    })

    it('keeps the place in the song when the phone refuses to go on', async () => {
      await play([song(1), song(2)])
      first.playedTo(60)
      store().togglePlay()
      await nextTick()
      first.isRefused = true
      store().togglePlay()
      await vi.waitFor(() => expect(store().isPlaying).toBe(false))
      first.isRefused = false

      store().togglePlay()
      await nextTick()

      expect(isHeard(first)).toBe(true)
      expect(first.currentTime).toBe(60)
    })

    it('does not try for ever when the phone refuses both', async () => {
      await play([song(1), song(2)])
      first.playedTo(81)
      first.isRefused = true
      second.isRefused = true

      first.end()

      await vi.waitFor(() => expect(store().isPlaying).toBe(false))
    })

    it('starts the next song on a locked phone without a question to the server', async () => {
      await play([song(1), song(2)])
      setAway(true)

      first.end()

      expect(first.src).toBe(urlOf(song(2)))
      expect(isHeard(first)).toBe(true)
      expect(asked('can-stream')).toEqual([])
    })
  })

  it('wakes both elements in the first tap, or an iPhone refuses the second one later', () => {
    const before = [first.loads, second.loads]

    store().playTrack(song(1))

    // Before the answer of the server: after it the tap is over.
    expect([first.loads > before[0], second.loads > before[1]]).toEqual([true, true])
  })

  it('gives both the loudness', async () => {
    store().setVolume(0.4)
    expect([first.volume, second.volume]).toEqual([0.4, 0.4])

    store().toggleMute()
    expect([first.muted, second.muted]).toEqual([true, true])
    store().setVolume(1)
  })

  it('stops the last notes too when somebody presses pause', async () => {
    await play([song(1), song(2)])
    setAway(true)
    first.playedTo(81)
    first.playedTo(99.7)

    store().togglePlay()

    expect([isHeard(first), isHeard(second)]).toEqual([false, false])
  })

  it('does not run through the queue when a song "ends" with a length of 0', async () => {
    await play([song(1), song(2)])
    first.duration = 0

    first.end()
    await nextTick()

    expect(store().currentIndex).toBe(0)
  })

  describe('with videos of YouTube in the queue', () => {
    it('plays the next song of our own while nobody sees the video', async () => {
      await play([song(1), video(2), song(3)])
      setAway(true)
      first.playedTo(81)
      expect(second.src).toBe(urlOf(song(3)))

      first.playedTo(99.7)

      expect(store().currentTrack.title).toBe('Song 3')
    })

    it('goes back to a song of our own as well', async () => {
      await play([song(1), video(2), song(3)], 2)
      setAway(true)

      await store().skipPrevious()

      expect(store().currentTrack.title).toBe('Song 1')
    })

    it('plays the video when somebody is there', async () => {
      await play([song(1), video(2), song(3)])
      first.playedTo(81)
      expect(second.src).toBe('')

      first.end()

      expect(store().currentTrack.title).toBe('Song 2')
      expect(youtube.paused).toBe(false)
    })

    it('changes its mind when the phone is locked in the last seconds', async () => {
      await play([song(1), video(2), song(3)])
      first.playedTo(90)
      setAway(true)
      first.playedTo(91)
      expect(second.src).toBe(urlOf(song(3)))
    })

    it('is not "playing" any more after the last video', async () => {
      await play([song(1), video(2)], 1)
      startVideo()

      youtube.onState(0)
      await nextTick()

      expect(store()).toMatchObject({ isPlaying: false, currentIndex: 1 })
    })

    it('stops when there are only videos', async () => {
      await play([song(1), video(2), video(3)])
      setAway(true)

      first.end()
      await nextTick()

      expect(store()).toMatchObject({ isPlaying: false, currentIndex: 0 })
      expect(youtube.paused).toBe(true)
    })
  })

  describe('a video that nobody sees', () => {
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      store().playTrack(video(1))
      await nextTick()
      expect(store().isPlaying).toBe(true)
    })
    afterEach(() => { vi.useRealTimers() })

    it('is silent, and goes on when somebody comes back', () => {
      setAway(true)
      expect(youtube.paused).toBe(true)
      expect(store().isPlaying).toBe(false)

      setAway(false)
      expect(youtube.paused).toBe(false)
      expect(store().isPlaying).toBe(true)
    })

    it('stays silent after a long break', () => {
      setAway(true)
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)
      setAway(false)
      expect(youtube.paused).toBe(true)
    })

    it('stays silent when it was paused before', () => {
      setAway(true)
      setAway(false)
      store().togglePlay()
      setAway(true)
      setAway(false)
      expect(youtube.paused).toBe(true)
    })

    it('stays silent when another song was chosen meanwhile', async () => {
      setAway(true)
      store().playTrack(song(2))
      await nextTick()
      setAway(false)
      expect(youtube.paused).toBe(true)
      expect(store().currentTrack.title).toBe('Song 2')
    })

    it('is stopped again when a key of the phone has started it', () => {
      setAway(true)
      const player = startVideo()

      youtube.onState(1)

      expect(player.pauseVideo).toHaveBeenCalledOnce()
      expect(store().isPlaying).toBe(false)
    })

    it('says that somebody is back, once for each time', () => {
      const back = vi.fn()
      youtube.addEventListener('returned', back)
      setAway(true)
      setAway(false)
      setAway(true)
      setAway(false)
      expect(back).toHaveBeenCalledTimes(2)
    })
  })
})
