import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePlayerStore } from '@/store'
import { startMediaSession } from './mediaSession'

const ours = (n, more) => ({ _id: `song-${n}`, title: `Song ${n}`, artistName: 'Ali', streamUrl: `/api/music/stream/song-${n}`, coverUrl: `https://covers/${n}.webp`, ...more })
const video = (n) => ({ _id: `video-${n}`, title: `Video ${n}`, artistName: 'Atif', source: 'youtube', streamUrl: 'youtube:abcdefghijk' })

describe('the lock screen of the phone', () => {
  const start = usePlayerStore.getState()
  let session
  let stop
  let keys

  const show = (state) => usePlayerStore.setState(state)
  const usable = () => Object.keys(keys).filter((name) => keys[name]).sort()

  beforeEach(() => {
    keys = {}
    session = {
      metadata: null,
      playbackState: 'none',
      setActionHandler: vi.fn((name, press) => { keys[name] = press }),
      setPositionState: vi.fn(),
    }
    vi.stubGlobal('MediaMetadata', class { constructor(facts) { Object.assign(this, facts) } })
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
    show({ ...start, currentTrack: null, queue: [], togglePlay: vi.fn(), seekTo: vi.fn(), skipNext: vi.fn(), skipPrevious: vi.fn() })
    stop = startMediaSession()
  })

  afterEach(() => {
    stop()
    delete navigator.mediaSession
    vi.unstubAllGlobals()
    usePlayerStore.setState(start, true)
  })

  it('shows name, singer and cover of an own song, and changes them with the next one', () => {
    show({ currentTrack: ours(1), queue: [ours(1), ours(2)], isPlaying: true })
    expect(session.metadata).toMatchObject({ title: 'Song 1', artist: 'Ali', artwork: [{ src: 'https://covers/1.webp' }] })
    expect(session.playbackState).toBe('playing')

    show({ currentTrack: ours(2, { coverUrl: '' }) })
    expect(session.metadata).toMatchObject({ title: 'Song 2', artwork: [{ src: '/icons/icon-512.png' }] })
  })

  it('has a key for everything the player can do', () => {
    show({ currentTrack: ours(1), queue: [ours(1), ours(2)], isPlaying: false })
    const { togglePlay, seekTo, skipNext, skipPrevious } = usePlayerStore.getState()

    keys.nexttrack()
    keys.previoustrack()
    keys.seekto({ seekTime: 42 })
    expect(skipNext).toHaveBeenCalledOnce()
    expect(skipPrevious).toHaveBeenCalledOnce()
    expect(seekTo).toHaveBeenCalledExactlyOnceWith(42)

    // Pressed twice, or pressed late: play never stops a song and pause never starts one.
    keys.pause()
    expect(togglePlay).not.toHaveBeenCalled()
    keys.play()
    expect(togglePlay).toHaveBeenCalledOnce()
    show({ isPlaying: true })
    keys.play()
    expect(togglePlay).toHaveBeenCalledOnce()
    keys.pause()
    expect(togglePlay).toHaveBeenCalledTimes(2)
  })

  it('has no keys for previous and next while there is only one song', () => {
    show({ currentTrack: ours(1), queue: [ours(1)] })
    expect(usable()).toEqual(['enterpictureinpicture', 'pause', 'play', 'seekto'])
    show({ queue: [ours(1), ours(2)] })
    expect(usable()).toEqual(['enterpictureinpicture', 'nexttrack', 'pause', 'play', 'previoustrack', 'seekto'])
  })

  it('stays away from a video of YouTube, also after an own song', () => {
    show({ currentTrack: ours(1), queue: [ours(1), video(1)], isPlaying: true, duration: 100 })
    show({ currentTrack: video(1), isPlaying: true, duration: 200 })

    expect(session.metadata).toBeNull()
    expect(session.playbackState).toBe('none')
    expect(usable()).toEqual([])
    expect(session.setPositionState).toHaveBeenLastCalledWith(undefined)
  })

  it('tells an iPhone that this page is a player, with the first own song', () => {
    const audioSession = { type: 'auto' }
    Object.defineProperty(navigator, 'audioSession', { value: audioSession, configurable: true })

    show({ currentTrack: video(1), queue: [video(1), ours(1)] })
    expect(audioSession.type).toBe('auto')
    show({ currentTrack: ours(1) })
    expect(audioSession.type).toBe('playback')

    delete navigator.audioSession
  })

  it('is empty when the player is closed', () => {
    show({ currentTrack: ours(1), queue: [ours(1)], isPlaying: true })
    show({ currentTrack: null, queue: [], isPlaying: false })
    expect(session.metadata).toBeNull()
    expect(session.playbackState).toBe('none')
    expect(usable()).toEqual([])
  })

  it('tells the time when it changes in an unexpected way, not four times a second', () => {
    show({ currentTrack: ours(1), queue: [ours(1)], isPlaying: true, progress: 0, duration: 0 })
    expect(session.setPositionState).toHaveBeenLastCalledWith(undefined)
    show({ duration: 180 })
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 180, position: 0 })

    session.setPositionState.mockClear()
    for (let progress = 0.25; progress <= 5; progress += 0.25) show({ progress })
    expect(session.setPositionState).not.toHaveBeenCalled()

    show({ progress: 90 })
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 180, position: 90 })
    show({ isPlaying: false })
    expect(session.setPositionState).toHaveBeenCalledTimes(2)
    // A position behind the end is an error for the browser.
    show({ progress: 200 })
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 180, position: 180 })
  })

  it('does nothing in a browser without a lock screen, and forgives a key it does not know', () => {
    stop()
    delete navigator.mediaSession
    expect(startMediaSession()).toBeTypeOf('function')

    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
    session.setActionHandler.mockImplementation((name, press) => {
      if (name === 'seekto') throw new TypeError('not known')
      keys[name] = press
    })
    show({ currentTrack: ours(1), queue: [ours(1), ours(2)] })
    stop = startMediaSession()
    expect(usable()).toEqual(['enterpictureinpicture', 'nexttrack', 'pause', 'play', 'previoustrack'])
  })
})
