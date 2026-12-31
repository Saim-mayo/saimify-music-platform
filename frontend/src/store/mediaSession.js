// The song on the lock screen of a phone: cover, name, and keys for play, next and the time line.
// Only for sound of our own. A video of YouTube may not play where nobody sees it, so it gets no keys here.
import { getArtistName, getCoverUrl } from '@/domain/media'
import { useMiniWindowStore } from './miniWindowStore'
import { usePlayerStore } from './playerStore'
import { isYouTubeUrl } from './youtubeMedia'

const COVER_OF_THE_APP = '/icons/icon-512.png'
const JUMP_SECONDS = 2

const player = () => usePlayerStore.getState()

// The store has one key for both, a lock screen has two.
const setPlaying = (isWanted) => {
  if (player().isPlaying !== isWanted) player().togglePlay()
}

// No keys for "10 seconds back": an iPhone would show them in the place of previous and next.
const KEYS = {
  play: () => setPlaying(true),
  pause: () => setPlaying(false),
  seekto: ({ seekTime }) => player().seekTo(seekTime),
  previoustrack: () => player().skipPrevious(),
  nexttrack: () => player().skipNext(),
  // Chrome presses this one itself when somebody goes to another tab, after it has asked for permission.
  enterpictureinpicture: () => useMiniWindowStore.getState().open(),
}
const KEYS_OF_A_QUEUE = ['previoustrack', 'nexttrack']

const isOurs = (track) => Boolean(track) && !isYouTubeUrl(track.streamUrl)

const showSong = (session, { currentTrack: track, queue }) => {
  // An iPhone can silence a page after some seconds in the background. Not one that says it is a player.
  if (isOurs(track) && navigator.audioSession) navigator.audioSession.type = 'playback'

  session.metadata = isOurs(track)
    ? new window.MediaMetadata({
      title: track.title,
      artist: getArtistName(track),
      artwork: [{ src: getCoverUrl(track) || COVER_OF_THE_APP }],
    })
    : null

  for (const [name, press] of Object.entries(KEYS)) {
    const isUseful = isOurs(track) && (queue.length > 1 || !KEYS_OF_A_QUEUE.includes(name))
    try {
      session.setActionHandler(name, isUseful ? press : null)
    } catch {
      // An old browser does not know this key.
    }
  }
}

// The phone moves the line by itself. It only has to know where it starts, and how long the song is.
const showTime = (session, { currentTrack, progress, duration }) => {
  const isKnown = isOurs(currentTrack) && duration > 0
  session.setPositionState?.(isKnown ? { duration, position: Math.min(progress, duration) } : undefined)
}

/** Keeps the lock screen the same as the player. Returns a function that ends it. */
export const startMediaSession = () => {
  const session = navigator.mediaSession
  if (!session) return () => {}

  const update = (state, before = {}) => {
    const isOtherSong = state.currentTrack?._id !== before.currentTrack?._id
    const isTurned = isOtherSong || state.isPlaying !== before.isPlaying
    const hasJumped = Math.abs(state.progress - before.progress) > JUMP_SECONDS

    if (isOtherSong || state.queue.length !== before.queue?.length) showSong(session, state)
    if (isTurned) session.playbackState = !isOurs(state.currentTrack) ? 'none' : state.isPlaying ? 'playing' : 'paused'
    if (isTurned || hasJumped || state.duration !== before.duration) showTime(session, state)
  }

  update(player())
  return usePlayerStore.subscribe(update)
}
