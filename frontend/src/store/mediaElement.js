// One element for the player, two things behind it: the <audio> element for our
// own songs and the YouTube player for the others. Only the one that has the
// current song is heard, and only its events are passed on.
import { isYouTubeUrl, youtubeMedia } from './youtubeMedia'

const EVENTS = ['play', 'playing', 'pause', 'timeupdate', 'loadedmetadata', 'canplay', 'seeked', 'ended', 'error']

const created = new WeakMap()

export const createMediaElement = (audio, youtube = youtubeMedia) => {
  const media = new EventTarget()
  let active = audio

  for (const backend of [audio, youtube]) {
    for (const type of EVENTS) {
      backend.addEventListener(type, () => {
        if (active === backend) media.dispatchEvent(new Event(type))
      })
    }
  }

  const clear = (backend) => {
    backend.pause()
    backend.removeAttribute('src')
    backend.load()
  }

  Object.defineProperties(media, {
    src: {
      get: () => active.src,
      set: (url) => {
        const next = isYouTubeUrl(url) ? youtube : audio
        if (next !== active) {
          const previous = active
          active = next
          clear(previous)
        }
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
    // Both get the loudness, so it stays when the kind of song changes.
    volume: {
      get: () => audio.volume,
      set: (value) => { audio.volume = value; youtube.volume = value },
    },
    muted: {
      get: () => audio.muted,
      set: (value) => { audio.muted = value; youtube.muted = value },
    },
  })

  media.play = () => active.play()
  media.pause = () => active.pause()
  media.load = () => active.load()
  media.removeAttribute = (name) => active.removeAttribute(name)

  return media
}

export const getMediaElement = (audio) => {
  if (!created.has(audio)) created.set(audio, createMediaElement(audio))
  return created.get(audio)
}
