// One element for the player, three things behind it: two <audio> elements for our own songs
// and the YouTube player for the others. Only the one that has the current song is heard, and
// only its events are passed on.
//
// Why two <audio> elements: a locked phone ends the music as soon as it is silent for a moment.
// So the next song waits in the second one and can start over the last notes of the first.
import { isYouTubeUrl, youtubeMedia } from './youtubeMedia'

const EVENTS = ['play', 'playing', 'pause', 'timeupdate', 'loadedmetadata', 'canplay', 'seeked', 'ended', 'error']
const HAS_SOUND_TO_PLAY = 3 // HTMLMediaElement.HAVE_FUTURE_DATA
const LAST_NOTES_SECONDS = 1

const created = new WeakMap()

const clear = (backend) => {
  backend.pause()
  backend.removeAttribute('src')
  backend.load()
}

export const createMediaElement = (audio, youtube = youtubeMedia, second = audio.cloneNode?.()) => {
  const media = new EventTarget()
  const backends = [audio, second, youtube].filter(Boolean)
  let own = audio
  let spare = second
  let active = audio
  let preparedSrc = ''
  // An element that took over the music and has not played yet.
  let untried = null

  for (const backend of backends) {
    for (const type of EVENTS) {
      backend.addEventListener(type, () => {
        if (active === backend) media.dispatchEvent(new Event(type))
        else if (type === 'ended' && backend === spare) clear(spare)
      })
    }
  }

  const swap = () => {
    [own, spare] = [spare, own]
    active = own
  }

  // The song that was prepared, or the last notes of the one before.
  const clearSpare = () => {
    preparedSrc = ''
    untried = null
    if (spare?.src) clear(spare)
  }

  Object.defineProperties(media, {
    src: {
      get: () => active.src,
      set: (url) => {
        const next = isYouTubeUrl(url) ? youtube : own
        if (next !== active) {
          const previous = active
          active = next
          clear(previous)
        }
        clearSpare()
        active.src = url
      },
    },
    currentTime: {
      get: () => active.currentTime,
      set: (value) => { active.currentTime = value },
    },
    currentSrc: { get: () => active.currentSrc },
    duration: { get: () => active.duration },
    paused: { get: () => active.paused },
    readyState: { get: () => active.readyState },
    error: { get: () => active.error },
    // All get the loudness, so it stays when another one plays.
    volume: {
      get: () => audio.volume,
      set: (value) => { for (const backend of backends) backend.volume = value },
    },
    muted: {
      get: () => audio.muted,
      set: (value) => { for (const backend of backends) backend.muted = value },
    },
    preparedSrc: { get: () => preparedSrc },
    // The prepared song would start without a pause.
    isPrepared: { get: () => Boolean(preparedSrc) && !spare.error && spare.readyState >= HAS_SOUND_TO_PLAY },
  })

  // Loads the next song of our own while the current one still plays.
  media.prepare = (url) => {
    // Not while the last notes of the song before come out of the second element.
    if (!spare || url === preparedSrc || !spare.paused) return
    preparedSrc = url
    spare.src = url
    spare.load()
  }

  // Goes over to the prepared song. false: this one was not prepared, or its file was refused.
  media.changeTo = (url) => {
    if (!preparedSrc || url !== preparedSrc || spare.error) return false
    const isAtItsEnd = !own.paused && own.duration - own.currentTime < LAST_NOTES_SECONDS
    preparedSrc = ''
    swap()
    untried = own
    if (!isAtItsEnd) clear(spare)
    return true
  }

  media.play = async () => {
    const element = active
    try {
      await element.play()
      if (element === untried) untried = null
    } catch (error) {
      if (error?.name !== 'NotAllowedError') throw error
      // Two calls at the same time: the other one has done what follows here.
      if (element !== active) return
      if (element !== untried) throw error

      // A phone can refuse an element that never played after a tap. Then the one that was
      // heard until now takes the song, as if there were only one.
      const url = element.src
      swap()
      clearSpare()
      own.src = url
      own.load()
      await own.play()
    }
  }

  media.pause = () => {
    active.pause()
    if (spare && !spare.paused) clearSpare()
  }

  media.load = () => {
    active.load()
    // An iPhone only plays an element that was loaded in a tap once. The first load() comes from one.
    if (spare && !spare.src) spare.load()
  }

  media.removeAttribute = (name) => {
    active.removeAttribute(name)
    if (name === 'src') clearSpare()
  }

  return media
}

export const getMediaElement = (audio) => {
  if (!created.has(audio)) created.set(audio, createMediaElement(audio))
  return created.get(audio)
}
