import { getTrackId } from '@/domain/media'
import { usePlayerStore } from '@/store'

// Play goes in order and shuffle does not, whatever was switched on before.
const setShuffle = (isWanted) => {
  const { shuffleEnabled, toggleShuffle } = usePlayerStore.getState()
  if (shuffleEnabled !== isWanted) toggleShuffle()
}

/**
 * The two keys of a whole list: an album, a playlist, the liked songs.
 * from: { type, id, label }, the same that the rows of the list get.
 */
export default function usePlayAll(songs, from) {
  // The same song can be in many lists. Only the one it was started from shows that it plays.
  const isNow = usePlayerStore(({ isStageOpen, playbackContext, currentTrack }) => (
    isStageOpen && playbackContext?.id === from.id && songs.some((song) => getTrackId(song) === currentTrack?._id)
  ))
  const isPlaying = usePlayerStore((state) => state.isPlaying) && isNow

  const play = () => {
    const { currentTrack, progress, togglePlay, playTrack } = usePlayerStore.getState()
    // After the last song the player stays there, also when that one could not be played. Then the key begins the list
    // again, and not this one song.
    const isOver = !isPlaying && !progress && getTrackId(songs.at(-1)) === currentTrack?._id
    if (isNow && !isOver) {
      togglePlay()
      return
    }
    setShuffle(false)
    playTrack(songs[0], songs, 0, from)
  }

  const shuffle = () => {
    const { currentTrack, playTrack } = usePlayerStore.getState()
    setShuffle(true)
    // Never the song that plays already: it would go on, and the key would seem to do nothing.
    const others = songs.filter((song) => getTrackId(song) !== currentTrack?._id)
    const first = others[Math.floor(Math.random() * others.length)]
    playTrack(first, songs, songs.indexOf(first), from)
  }

  return { isNow, isPlaying, play, shuffle }
}
