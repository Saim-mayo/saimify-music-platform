import { useEffect } from 'react'
import { getTrackId } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { youtubeMedia } from '@/store/youtubeMedia'

/**
 * What a row or a card of a song has to know. songs: the list it is in, so the next one plays after it.
 * from: what the player shows as the place it comes from.
 */
export default function useSong(song, songs, from = null) {
  const id = getTrackId(song)
  // Only yes or no, so a list does not draw itself again four times a second.
  const isNow = usePlayerStore((state) => state.isStageOpen && state.currentTrack?._id === id)
  const isPlaying = usePlayerStore((state) => state.isPlaying && state.isStageOpen && state.currentTrack?._id === id)

  // The player of YouTube is only fetched where one of its songs is seen. A phone lets a video start in the
  // moment of the tap, so it has to be here before.
  const isVideo = song.source === 'youtube'
  useEffect(() => {
    if (isVideo) youtubeMedia.prepare()
  }, [isVideo])

  const play = () => {
    const { togglePlay, playTrack } = usePlayerStore.getState()
    if (isNow) togglePlay()
    else playTrack(song, songs, songs ? songs.indexOf(song) : 0, from)
  }

  return { id, isNow, isPlaying, play }
}
