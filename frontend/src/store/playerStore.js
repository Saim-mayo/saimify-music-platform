import { create } from 'zustand'
import { addToQueue, apiClient, clearQueue, getCurrentQueue, getFullQueue, recordPlay, replaceQueue, toggleRepeat as updateRepeat, toggleShuffle as updateShuffle } from '@/api'
import { expectSecondTap } from '@/utils/secondTap'
import { dispatchErrorToast } from '@/utils/toast'
import { isSameStreamUrl } from './audioUrlUtils'
import { isYouTubeUrl, NO_PLAYER } from './youtubeMedia'
import { isLocalTrack, normalizeTrack } from '@/domain/media'

// false from the moment a song is loaded, or has ended, until its sound starts.
// Then the play is counted. The sound counts and not the button: the next song
// starts without one, and a song that may not be played makes no sound.
let isPlayCounted = true

// A locked phone, another app or another tab.
const isAway = () => Boolean(globalThis.document?.hidden)

// The ids of the songs that could not be played. "Next" and "previous" pass them: so the way back leads further than to
// such a song, and the way through a queue of them ends. Whoever chooses such a song or a new list, or goes on after the
// music was over, tries them again.
const broken = new Set()

// A video only plays where it is seen (rule of YouTube). While nobody looks, the queue goes on with songs of our own.
const mayPlayNow = (track) => !broken.has(track?._id) && (!isAway() || !isYouTubeUrl(track?.streamUrl))

// Seconds before the end of a song. First the next one is loaded. Then, while nobody looks, it starts over the
// last notes: a locked phone ends the music when there is silence between two songs.
const PREPARE_AT = 20
const CHANGE_AT = 0.5

// What shuffle has drawn: `track` comes after `after`.
let drawn = {}

// The place in the queue that plays after this one. undefined: nothing comes any more.
const findNextPlace = ({ queue, currentIndex, repeatEnabled, shuffleEnabled, wanted }) => {
  const places = [...queue.keys()]
  const others = [...places.slice(currentIndex + 1), ...places.slice(0, currentIndex)]
  const coming = shuffleEnabled || repeatEnabled ? others : places.slice(currentIndex + 1)
  const playable = coming.filter((place) => mayPlayNow(queue[place]))

  // A queue of one song that repeats: it starts again.
  if (!playable.length) return repeatEnabled && mayPlayNow(queue[currentIndex]) ? currentIndex : undefined
  if (!shuffleEnabled) return playable[0]
  // What somebody has put into the queue comes before the draw.
  const [wantedPlace] = wanted.flatMap((id) => playable.filter((place) => queue[place]._id === id))
  if (wantedPlace !== undefined) return wantedPlace
  // Shuffle draws once for each song. The next one is loaded early, and a video cannot be: with a new draw
  // at every try, only a song of our own would ever come.
  const drawnPlace = () => playable.find((place) => queue[place] === drawn.track)
  if (drawn.after !== queue[currentIndex] || drawnPlace() === undefined) {
    drawn = { after: queue[currentIndex], track: queue[playable[Math.floor(Math.random() * playable.length)]] }
  }
  return drawnPlace()
}

// The server keeps a copy of the queue. One request after the other: two at the same time can arrive in
// the wrong order, and then the old list would win.
let lastRequest = Promise.resolve()
const inOrder = (send) => {
  lastRequest = lastRequest.then(send, send)
  return lastRequest
}

const isOfServer = (track) => Boolean(track?._id) && !isLocalTrack(track)

// The files of this device stay here. The server only gets to know its own songs.
const saveQueue = ({ queue, currentIndex }, isLastOneGone = false) => {
  const ids = queue.filter(isOfServer).map((track) => track._id)
  // Only files: the queue from before stays on the server, for another day.
  if (queue.length && !ids.length && !isLastOneGone) return
  // While a file plays, it is the song before it.
  const place = Math.max(0, queue.slice(0, currentIndex + 1).filter(isOfServer).length - 1)
  // No message when it fails: the next change sends the whole list again.
  inOrder(() => (ids.length ? replaceQueue({ queue: ids, currentIndex: place }) : clearQueue())).catch(() => {})
}

const whyBroken = (track) => (isLocalTrack(track) ? `This device cannot play "${track.title}".` : `YouTube cannot play "${track.title}" here.`)

// Nothing comes any more. On a locked phone that can also be a video, which waits until somebody looks: then the queue
// is not over.
const stop = ({ queue, currentIndex }) => ({ isPlaying: false, isOver: !isAway() || !queue[currentIndex + 1] })

/** A video can be removed or closed for other sites, and not every device knows every kind of file. The next one plays. */
const skipBroken = async (track, message = whyBroken(track)) => {
  dispatchErrorToast(null, message)
  broken.add(track._id)
  await usePlayerStore.getState().skipNext()
  // Not its place in the list: somebody can have chosen the first song of another list meanwhile.
  if (usePlayerStore.getState().currentTrack?._id !== track._id) return
  // Nothing is left. When no song of the queue plays, the keys would be dead: they try all of them again.
  usePlayerStore.setState(stop)
  if (usePlayerStore.getState().queue.every(({ _id }) => broken.has(_id))) broken.clear()
}

// localSongsStore.js reads the files again, with new addresses. It knows the player already, so it hands this over.
let renewFiles = async () => []
export const onDeadFiles = (renew) => { renewFiles = renew }

// An address that is only seconds old is not dead. When it fails too, the reason is the file.
const NEW_FOR = 10_000
let renewedAt = 0

// Browsers tell a failure twice: with the event "error" and with the answer of play(). Reset with each new try.
let isFailureKnown = false

// How often somebody pressed pause. While the server is asked for a song, or while the files are read again, there is no
// sound yet that could be paused. The song must not start after that.
let pauses = 0

/**
 * A file of this device does not play. Its address lives in the memory of the browser, and an iPhone can empty that
 * while the app is away (https://bugs.webkit.org/show_bug.cgi?id=277615). The file is still stored. So all files get
 * a new address first, and only one that fails again is skipped. true: the song plays, or is on its way.
 */
const renewOrSkip = async (track) => {
  const { getState: get, setState: set } = usePlayerStore
  // The second message can also come when the song has got its new address already.
  if (isFailureKnown || get().currentTrack?.streamUrl !== track.streamUrl) return true
  isFailureKnown = true
  if (Date.now() - renewedAt < NEW_FOR) {
    await skipBroken(track)
    return false
  }

  const startAt = get().progress
  const pausesBefore = pauses
  const isStillChosen = () => get().currentTrack?._id === track._id
  let files
  try {
    files = await renewFiles()
  } catch {
    // Before iOS 26.5 the storage cannot be opened again either, until the page is loaded anew.
    if (isStillChosen()) {
      set({ isPlaying: false })
      dispatchErrorToast(null, 'Your files cannot be read right now. Close Saimify and open it again.')
    }
    return false
  }

  renewedAt = Date.now()
  const renew = (item) => normalizeTrack(files.find((file) => file._id === item._id)) || item
  const { queue, currentTrack, isPlaying, progress } = get()
  set({ queue: queue.map(renew), currentTrack: currentTrack && renew(currentTrack) })
  if (isStillChosen()) return pauses === pausesBefore ? ensureCurrentTrackLoaded(set, get, true, startAt) : true
  // Another file, chosen meanwhile, plays from an address that has just been given back.
  if (isPlaying && isLocalTrack(currentTrack)) await ensureCurrentTrackLoaded(set, get, true, progress)
  return false
}

const authorizeAndLoadAudio = async (audio, track, shouldPlay, isStillChosen, startsNow, from) => {
  if (!audio || !track?._id || !track.streamUrl) return false
  isFailureKnown = false

  // Not currentSrc: that keeps the old address after src was removed.
  const isLoaded = () => isSameStreamUrl(audio.src, track.streamUrl)

  // The next song of the queue is here already. It only has to start.
  if (!isLoaded() && audio.changeTo?.(track.streamUrl)) isPlayCounted = false

  // On a locked phone the music would end while a question is on its way to the server. So there the next
  // song starts at once, and so does a song that goes on after a pause. The server checks the same rules
  // when it sends the file. If it says no, there is an error, and then we ask for the reason.
  const startsAtOnce = !audio.error && (isAway() || isLoaded())

  // Only reload if the track source has changed
  if (!isLoaded() && !startsAtOnce) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }

  // A video is played by YouTube, not by our server: nothing to ask and no
  // daily limit (rule of YouTube). A file of this device does not need the server either.
  if (!isYouTubeUrl(track.streamUrl) && !isLocalTrack(track) && !startsAtOnce) {
    try {
      await apiClient.get(`/music/can-stream/${encodeURIComponent(String(track._id))}`)
    } catch (error) {
      if (!isStillChosen()) return false
      // Taken out of the app while it stood in a queue. The songs after it are still there.
      if (error?.response?.status === 404) await skipBroken(track, `"${track.title}" is not in Saimify any more.`)
      else dispatchErrorToast(error)
      return false
    }
  }

  // Answers can come in another order than the clicks. A late one must not
  // start its song over the one that was chosen after it.
  if (!isStillChosen()) return false

  try {
    // Only set src and load if it's a different track, or if the same track
    // stopped with an error. Then it goes on where it stopped.
    const isSameTrack = isLoaded()
    if (!isSameTrack || audio.error) {
      const startAt = isSameTrack ? audio.currentTime : from
      if (!isSameTrack) isPlayCounted = false
      audio.src = track.streamUrl
      audio.load()
      if (startAt > 0) audio.currentTime = startAt
    }

    if (shouldPlay) {
      startsNow()
      await audio.play()
    }
    return true
  } catch (error) {
    // Another load() or a pause() came before the sound. Whoever did that has already said what is true now.
    if (error?.name === 'AbortError') return true
    if (error?.name !== 'NotSupportedError' || !isStillChosen()) return false
    // The file does not play. Safari says it here first, others with the event "error". For a song of the server the
    // event is enough, see failed(): with "paused" from here it would think that nobody listens.
    return isLocalTrack(track) ? renewOrSkip(track) : true
  }
}

const ensureCurrentTrackLoaded = async (set, get, shouldPlay = false, startAt = 0) => {
  const audio = get().audioElement
  const track = get().currentTrack
  if (!audio || !track?.streamUrl) return false
  const pausesBefore = pauses
  const isStillChosen = () => get().currentTrack?._id === track._id && pauses === pausesBefore
  // Said together with play(), not when the browser tells of it a moment later. The page follows this word: with
  // "paused" from the song before, it would stop the one that has just begun.
  const startsNow = () => set({ isPlaying: true })
  const authorized = await authorizeAndLoadAudio(audio, track, shouldPlay, isStillChosen, startsNow, startAt)
  if (!authorized && isStillChosen()) {
    set({ isPlaying: false })
  }
  return authorized
}

// A jump that is not finished belongs to the old song.
const stopSeeking = (get) => get()._seekCleanup?.()

const without = (ids, songId) => ids.filter((id) => id !== songId)

// Plays another place of the queue. The list is already here, so nobody has to
// ask the server what comes next. It only gets to know the new place.
const playFromQueue = async (set, get, index) => {
  const { queue, currentIndex, wanted, isOver } = get()
  if (index === currentIndex) {
    get().seekTo(0)
    return
  }

  if (isOver) broken.clear()
  stopSeeking(get)
  set({ currentTrack: queue[index], currentIndex: index, wanted: without(wanted, queue[index]._id), progress: 0, duration: 0, isPlaying: true, isOver: false, isStageOpen: true, error: '' })
  saveQueue(get())
  await ensureCurrentTrackLoaded(set, get, true)
}

export const usePlayerStore = create((set, get) => ({
  currentTrack: null,
  queue: [],
  currentIndex: 0,
  // The ids of the songs that somebody has put into the queue. They play before the rest of the list, in this order.
  wanted: [],
  isPlaying: false,
  // true when the last song has ended, or could not be played, and nobody has started one since.
  isOver: false,
  progress: 0,
  duration: 0,
  // true from the moment a song is started until the player is closed. A song that is
  // only back from the saved queue is not on the stage: it waits in a small bar.
  isStageOpen: false,
  loadingQueue: false,
  error: '',
  repeatEnabled: false,
  shuffleEnabled: false,
  volume: 1,
  muted: false,
  isUserSeeking: false,
  audioElement: null,
  playbackContext: null,

  registerAudioElement(audioElement) {
    const prev = get().audioElement
    if (prev === audioElement) {
      return
    }
    // detach previous listeners if present
    try {
      if (prev && prev._playerListeners) {
        const { timeupdate, loadedmetadata, ended, playbackTurned, soundStarted, failed } = prev._playerListeners
        prev.removeEventListener('play', playbackTurned)
        prev.removeEventListener('playing', soundStarted)
        prev.removeEventListener('pause', playbackTurned)
        prev.removeEventListener('timeupdate', timeupdate)
        prev.removeEventListener('loadedmetadata', loadedmetadata)
        prev.removeEventListener('ended', ended)
        prev.removeEventListener('error', failed)
        delete prev._playerListeners
        try {
          // ensure any previous audio stops playing when replaced
          prev.pause()
          prev.removeAttribute('src')
          prev.load()
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }

    if (!audioElement) {
      set({ audioElement: null })
      return
    }

    const timeupdate = () => {
      try {
        if (get().isUserSeeking) {
          return
        }
        const nextProgress = Number(audioElement.currentTime) || 0
        const nextDuration = Number(audioElement.duration) || 0
        set({ progress: nextProgress })
        if (Number.isFinite(nextDuration) && nextDuration > 0) set({ duration: nextDuration })
        if (nextDuration > 0) prepareNext(nextDuration - nextProgress)
      } catch {
        // ignore
      }
    }

    const prepareNext = (secondsLeft) => {
      const { currentTrack, queue, repeatEnabled } = get()
      if (secondsLeft > PREPARE_AT || audioElement.paused || isYouTubeUrl(currentTrack?.streamUrl)) return

      const next = repeatEnabled ? currentTrack : queue[findNextPlace(get())]
      if (!next?.streamUrl || isYouTubeUrl(next.streamUrl)) return
      audioElement.prepare?.(next.streamUrl)
      if (secondsLeft < CHANGE_AT && isAway() && audioElement.isPrepared) ended()
    }

    // What is true stands in the element. An event can be late: when "paused" of the first tap arrives after the
    // second one, the song plays again already.
    const playbackTurned = () => {
      set({ isPlaying: !audioElement.paused })
    }

    const soundStarted = () => {
      const { currentTrack: track } = get()
      // Another song plays. When the one that has failed comes again, its link gets a new try.
      if (!lastFailure.startsWith(track?._id)) lastFailure = ''
      if (isPlayCounted || !track || !isSameStreamUrl(audioElement.src, track.streamUrl)) return

      isPlayCounted = true
      if (isLocalTrack(track)) return
      recordPlay(track._id)
        .then(({ playCount }) => {
          const { currentTrack } = get()
          if (currentTrack?._id === track._id) set({ currentTrack: { ...currentTrack, playCount } })
        })
        .catch(() => {})
    }

    const loadedmetadata = () => {
      try {
        const nextDuration = Number(audioElement.duration) || 0
        set({ duration: nextDuration })
        // Not the progress: Player.jsx sets it to 0 for a new song. Here it would break "pause" and "go on".
      } catch {
        // ignore
      }
    }

    const ended = () => {
      // iOS 27 says "ended" at once, with a length of 0, when a song starts without sound. The whole
      // queue would run through.
      if (audioElement.duration === 0) return

      isPlayCounted = false
      try {
        const { currentTrack, repeatEnabled, skipNext } = get()
        if (repeatEnabled) {
          set({ progress: 0 })
          if (!audioElement.changeTo?.(currentTrack.streamUrl)) audioElement.currentTime = 0
          audioElement.play().catch(() => {})
          return
        }
        // "Paused" only when nothing comes any more. Said for a moment between two songs, it could cost
        // us the lock screen: a phone puts a paused player away.
        set(findNextPlace(get()) === undefined ? { progress: 0, ...stop(get()) } : { progress: 0 })
        skipNext().catch(() => {})
      } catch {
        // ignore
      }
    }

    // The link of a song works for one to two hours. After a longer pause the
    // browser asks for the rest of the song with the old link and gets an
    // error. Loading the song again brings a new link.
    let lastFailure = ''
    const failed = () => {
      const { currentTrack: track, isPlaying } = get()
      // Nobody listens right now: pressing play will load the song again. Not
      // audioElement.paused, Chrome pauses by itself when a file fails.
      if (!track || !isPlaying) return

      if (isYouTubeUrl(track.streamUrl)) {
        if (audioElement.error?.code === NO_PLAYER) {
          // Not the fault of this video, and the next one would stay silent too.
          set({ isPlaying: false })
          dispatchErrorToast(null, 'YouTube cannot be reached. Check your internet, or whether this network blocks YouTube.')
        } else skipBroken(track).catch(() => {})
        return
      }
      if (isLocalTrack(track)) {
        renewOrSkip(track).catch(() => {})
        return
      }

      // One new try for each place in a song. If that fails too, the link is
      // not the reason.
      const failure = `${track._id} ${audioElement.currentTime}`
      if (failure === lastFailure) {
        set({ isPlaying: false })
        dispatchErrorToast(null, 'This song cannot be played right now.')
        return
      }
      lastFailure = failure
      ensureCurrentTrackLoaded(set, get, true).catch(() => {})
    }

    audioElement.addEventListener('play', playbackTurned)
    audioElement.addEventListener('playing', soundStarted)
    audioElement.addEventListener('pause', playbackTurned)
    audioElement.addEventListener('timeupdate', timeupdate)
    audioElement.addEventListener('loadedmetadata', loadedmetadata)
    audioElement.addEventListener('ended', ended)
    audioElement.addEventListener('error', failed)
    // attach for future cleanup
    audioElement._playerListeners = { timeupdate, loadedmetadata, ended, playbackTurned, soundStarted, failed }

    set({ audioElement })

    const currentTrack = get().currentTrack
    if (currentTrack && get().isPlaying && currentTrack.streamUrl) {
      ensureCurrentTrackLoaded(set, get, true).catch(() => {})
    }
  },

  resetPlayback() {
    const audio = get().audioElement
    stopSeeking(get)
    broken.clear()
    try {
      audio?.pause()
      if (audio) {
        audio.removeAttribute('src')
        audio.load()
      }
    } catch {
      // Ignore browser cleanup errors during logout.
    }
    set({
      currentTrack: null,
      queue: [],
      currentIndex: 0,
      wanted: [],
      isPlaying: false,
      progress: 0,
      duration: 0,
      isStageOpen: false,
      loadingQueue: false,
      error: '',
      playbackContext: null,
    })
  },

  // A video may not be hidden while it plays (rule of YouTube), so closing it
  // stops it. The song stays chosen: play opens it again from the start.
  closeVideo() {
    const audio = get().audioElement
    stopSeeking(get)
    audio?.pause()
    audio?.removeAttribute('src')
    audio?.load()
    set({ isPlaying: false, isStageOpen: false, progress: 0, duration: 0 })
  },

  setUserSeeking(flag) {
    const next = Boolean(flag)
    set({ isUserSeeking: next })
  },

  setPlaybackContext(context) {
    set({ playbackContext: context || null })
  },

  playTrack(track, queueTracks = null, index = 0, playbackContext = null) {
    const tracks = Array.isArray(queueTracks) && queueTracks.length ? queueTracks : [track]
    const normalizedTracks = tracks.map(normalizeTrack).filter(Boolean)
    if (!normalizedTracks.length) return null

    const safeIndex = Math.max(0, Math.min(index, normalizedTracks.length - 1))
    const selectedTrack = normalizedTracks[safeIndex]
    const audio = get().audioElement
    // It plays already, from another list. It goes on, only what comes after it is new.
    const goesOn = Boolean(audio) && !audio.paused && isSameStreamUrl(audio.src, selectedTrack.streamUrl)
    expectSecondTap()
    // A new choice: what failed before does not count any more.
    broken.clear()
    renewedAt = 0
    if (!goesOn) stopSeeking(get)
    const { queue, wanted } = get()
    set({
      queue: normalizedTracks,
      currentTrack: selectedTrack,
      currentIndex: safeIndex,
      wanted: tracks === queue ? without(wanted, selectedTrack._id) : [], // a tap in the queue keeps them, a new list does not
      ...(goesOn ? { isPlaying: true } : { isPlaying: false, progress: 0, duration: 0 }),
      isOver: false,
      isStageOpen: true,
      error: '',
      playbackContext,
    })
    saveQueue(get())

    if (selectedTrack.streamUrl) {
      ensureCurrentTrackLoaded(set, get, true)
        .then((authorized) => {
          if (!authorized && get().currentTrack?._id === selectedTrack._id) {
            set({ isPlaying: false })
          }
        })
        .catch(() => {
          set({ isPlaying: false })
        })
    }

    return selectedTrack
  },

  setTrack(track, index = 0, playbackContext = null) {
    return get().playTrack(track, null, index, playbackContext)
  },

  togglePlay() {
    const prev = get().isPlaying
    const next = !prev

    // Only update the state after the actual audio element confirms the new
    // playback state. This prevents the play button from showing as paused when
    // the song is already playing and avoids stale UI state.
    if (!next) {
      pauses += 1
      try {
        const audio = get().audioElement
        if (audio) {
          audio.pause()
          // A song that is still on its way does not tell that it was paused.
          set({ isPlaying: false })
        }
      } catch {
        // ignore
      }
      return
    }

    const audio = get().audioElement
    const currentTrack = get().currentTrack
    
    if (!audio || !currentTrack || !currentTrack.streamUrl) {
      set({ isPlaying: false })
      return
    }

    // Explicitly set isPlaying to true immediately to ensure UI updates
    // The 'play' event listener will also update this, but we set it here
    // to avoid timing issues where the button shows wrong state briefly
    if (get().isOver) broken.clear()
    set({ isPlaying: true, isOver: false, isStageOpen: true })

    ensureCurrentTrackLoaded(set, get, true, get().progress)
      .then((authorized) => {
        if (!authorized && get().currentTrack?._id === currentTrack._id) {
          set({ isPlaying: false })
        }
      })
      .catch(() => {
        set({ isPlaying: false })
      })
  },

  setProgress(value) {
    set({ progress: Number(value) || 0 })
  },

  setDuration(value) {
    set({ duration: Number(value) || 0 })
  },

  setVolume(value) {
    const volumeValue = Math.max(0, Math.min(1, Number(value) || 0))
    const nextMuted = volumeValue === 0
    set({ volume: volumeValue, muted: nextMuted })
    const audio = get().audioElement
    if (audio) {
      audio.volume = volumeValue
      audio.muted = nextMuted
    }
    return volumeValue
  },

  toggleMute() {
    const current = get().muted
    const nextMuted = !current
    set({ muted: nextMuted })
    const audio = get().audioElement
    if (audio) {
      audio.muted = nextMuted
    }
    return nextMuted
  },

  seekTo(value) {
    const nextValue = Number(value) || 0
    // Fall back to the track's known duration if the live <audio> element's
    // duration is 0/NaN/Infinity (can happen briefly with chunked/range
    // streaming before enough metadata has arrived).
    const rawDuration = Number(get().duration)
    const trackDuration = Number(get().currentTrack?.duration)
    const durationValue = Number.isFinite(rawDuration) && rawDuration > 0
      ? rawDuration
      : (Number.isFinite(trackDuration) && trackDuration > 0 ? trackDuration : 0)
    const cappedValue = Math.max(0, Math.min(nextValue, durationValue > 0 ? durationValue : nextValue))
    set({ progress: cappedValue })

    // Cancel any in-flight seek from a previous call before starting a new
    // one, so listeners never pile up across rapid/duplicate seek requests.
    const prevCleanup = get()._seekCleanup
    if (typeof prevCleanup === 'function') {
      try { prevCleanup() } catch { /* ignore */ }
    }

    const audio = get().audioElement
    if (!audio) {
      return cappedValue
    }

    const clearSeeking = () => {
      try {
        set({ isUserSeeking: false, _seekCleanup: null })
      } catch {
        // ignore
      }
    }

    set({ isUserSeeking: true })

    const attemptSeek = () => {
      if (!audio) return
      try {
        if (audio.readyState >= 1 || (Number.isFinite(audio.duration) && audio.duration > 0)) {
          audio.currentTime = cappedValue
        }
      } catch {
        // ignore
      }
    }

    const cleanup = () => {
      audio.removeEventListener('seeked', onSeeked)
      audio.removeEventListener('canplay', onMediaReady)
      audio.removeEventListener('loadedmetadata', onMediaReady)
    }

    const onSeeked = () => {
      try {
        const nextCurrentTime = Number(audio.currentTime) || cappedValue
        set({ progress: nextCurrentTime })
      } catch {
        // ignore
      }
      cleanup()
      clearSeeking()
    }

    const onMediaReady = () => {
      attemptSeek()
    }

    audio.addEventListener('seeked', onSeeked)
    audio.addEventListener('canplay', onMediaReady)
    audio.addEventListener('loadedmetadata', onMediaReady)
    set({ _seekCleanup: () => { cleanup(); clearSeeking() } })

    try {
      // Only force a fresh load if the element genuinely has no source
      // queued yet — reloading on every seek was resetting playback.
      if (audio.readyState === 0 && !audio.currentSrc) {
        audio.load()
      }
      attemptSeek()
    } catch {
      cleanup()
      clearSeeking()
      return cappedValue
    }

    if (get().isPlaying) {
      audio.play().catch(() => {})
    }

    return cappedValue
  },

  // Relative seek helper — e.g. skipBy(30) jumps forward 30s,
  // skipBy(-10) rewinds 10s. Powers the "+30s / -10s" transport controls.
  skipBy(seconds) {
    const delta = Number(seconds) || 0
    const current = Number(get().progress) || 0
    return get().seekTo(current + delta)
  },

  // Both change at once: "play" can be tapped before the server has answered. It only keeps a copy.
  async toggleRepeat() {
    const repeatEnabled = !get().repeatEnabled
    set({ repeatEnabled })
    try {
      return await updateRepeat(repeatEnabled ? 'all' : 'off')
    } catch (error) {
      set({ error: error?.response?.data?.message || 'Unable to update repeat mode.' })
      return null
    }
  },

  async toggleShuffle() {
    const shuffleEnabled = !get().shuffleEnabled
    set({ shuffleEnabled })
    try {
      return await updateShuffle(shuffleEnabled)
    } catch (error) {
      set({ error: error?.response?.data?.message || 'Unable to update shuffle mode.' })
      return null
    }
  },

  async skipNext() {
    const nextIndex = findNextPlace(get())
    // After the last song nothing comes, and the player stays where it is.
    if (get().queue[nextIndex]) await playFromQueue(set, get, nextIndex)
  },

  // Before the first song nothing comes either. Then the song starts again.
  async skipPrevious() {
    const { queue, currentIndex, repeatEnabled } = get()
    const places = [...queue.keys()].reverse()
    const before = places.slice(queue.length - currentIndex)
    const others = repeatEnabled ? [...before, ...places] : before
    const previousIndex = others.find((place) => mayPlayNow(queue[place])) ?? currentIndex

    if (queue[previousIndex]) await playFromQueue(set, get, previousIndex)
  },

  setQueue(queue, index = 0) {
    set({ queue: (queue || []).map(normalizeTrack).filter(Boolean), currentIndex: index, error: '' })
  },

  // The song plays after the current one and after the others that were added by hand. The queue is often a
  // long list, for example all known songs: at the end of it nobody would ever hear the song.
  async enqueueTrack(songId) {
    if (!songId) {
      const message = 'Invalid song selected for queue.'
      set({ error: message })
      throw new Error(message)
    }

    try {
      const response = await inOrder(() => addToQueue({ songId }))
      broken.delete(songId)
      const saved = (response?.queue || []).map(normalizeTrack).filter(Boolean)
      // Read after the answer: the list can be another one since the question was sent.
      const { queue, currentTrack, currentIndex, wanted } = get()
      const added = saved.find((track) => track._id === songId)

      if (!currentTrack) {
        // The first song of an empty player waits in the small bar. Without it nobody would see that it is there.
        set({ queue: saved, currentTrack: saved[0] || null, currentIndex: 0, error: '' })
      } else if (added && songId !== currentTrack._id) {
        const isOther = (track) => track._id !== songId
        const before = queue.slice(0, currentIndex).filter(isOther)
        const after = queue.slice(currentIndex + 1).filter(isOther)
        const rest = after.findIndex((track) => !wanted.includes(track._id))
        const place = rest < 0 ? after.length : rest
        set({
          queue: [...before, queue[currentIndex] || currentTrack, ...after.slice(0, place), added, ...after.slice(place)],
          currentIndex: before.length,
          wanted: [...without(wanted, songId), songId],
          error: '',
        })
        saveQueue(get())
      } else {
        set({ error: '' })
      }
      return response
    } catch (error) {
      const message = error?.response?.data?.message || 'Unable to add track to the queue.'
      set({ error: message })
      throw error
    }
  },

  // On the screen at once. An answer of the server can come after the next song has started.
  async removeFromQueue(songId) {
    if (!songId) {
      const message = 'Invalid song selected for removal.'
      set({ error: message })
      throw new Error(message)
    }

    const queue = Array.isArray(get().queue) ? get().queue : []
    const currentIndex = Number.isInteger(get().currentIndex) ? get().currentIndex : 0
    const removedIndex = queue.findIndex((track) => track && (String(track._id) === String(songId) || String(track.id) === String(songId)))

    if (removedIndex < 0) {
      return queue
    }

    const nextQueue = queue.filter((track, index) => index !== removedIndex)
    const isRemovingCurrent = removedIndex === currentIndex

    if (!nextQueue.length) {
      get().clearPlaybackQueue()
      return []
    }

    let nextIndex = currentIndex
    if (removedIndex < currentIndex) {
      nextIndex = Math.max(0, currentIndex - 1)
    } else if (isRemovingCurrent) {
      nextIndex = Math.min(currentIndex, nextQueue.length - 1)
    }

    const nextTrack = nextQueue[nextIndex] || null

    set({
      queue: nextQueue,
      currentIndex: nextIndex,
      currentTrack: nextTrack,
      ...(isRemovingCurrent && { progress: 0, duration: 0 }),
      error: '',
    })
    saveQueue(get(), isOfServer(queue[removedIndex]))

    if (isRemovingCurrent && nextTrack && get().isPlaying) {
      await ensureCurrentTrackLoaded(set, get, true)
    }

    return nextQueue
  },

  async refreshQueue() {
    set({ loadingQueue: true, error: '' })
    try {
      const [currentData, fullQueueData] = await Promise.all([getCurrentQueue(), getFullQueue()])
      const current = currentData?.song || currentData?.currentSong || null
      const queue = Array.isArray(fullQueueData?.queue) ? fullQueueData.queue : (currentData?.queue || [])
      const currentIndex = typeof currentData?.currentIndex === 'number' ? currentData.currentIndex : 0
      // A song that was started while this was loading is newer than the saved queue.
      if (get().isStageOpen) {
        set({ loadingQueue: false })
        return { currentData, fullQueueData }
      }
      set({
        currentTrack: normalizeTrack(current),
        queue: Array.isArray(queue) ? queue.map(normalizeTrack).filter(Boolean) : [],
        currentIndex,
        wanted: [],
        loadingQueue: false,
      })
      return { currentData, fullQueueData }
    } catch (error) {
      // If the backend returns 404 for empty queues, treat it as empty
      // and avoid throwing — this reduces client-side churn in dev.
      const status = error?.response?.status
      if (status === 404) {
        set(get().isStageOpen ? { loadingQueue: false } : { currentTrack: null, queue: [], currentIndex: 0, loadingQueue: false })
        return { currentData: null, fullQueueData: { queue: [] } }
      }
      const message = error?.response?.data?.message || 'Unable to load your queue.'
      set({ error: message, loadingQueue: false })
      throw error
    }
  },

  /** Stops the sound, forgets the queue and puts the player away. */
  clearPlaybackQueue() {
    // The server does not know about files: the queue that it keeps is the one from before, for another day.
    const isKnown = get().queue.some(isOfServer)
    get().resetPlayback()
    if (isKnown) saveQueue(get())
  },
}))