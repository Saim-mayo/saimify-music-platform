import { useEffect } from 'react'
import { getCoverUrl } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { readCover, tonesOfGenre } from '@/utils/coverLight'
import { showLight } from '@/utils/roomLight'

/** The light of the room comes from the cover of the page, as long as no song is on the stage. */
export default function useCoverLight(coverUrl, genre) {
  const isSongOn = usePlayerStore((state) => state.isStageOpen && Boolean(state.currentTrack))
  const waitingCover = usePlayerStore((state) => getCoverUrl(state.currentTrack))

  useEffect(() => {
    if (isSongOn) return undefined
    let isOld = false
    // The player also shows the light of a song that only waits in the small bar. Ours comes after it.
    Promise.all([readCover(coverUrl), readCover(waitingCover)]).then(([tones]) => {
      if (!isOld) showLight(tones || tonesOfGenre(genre))
    })
    return () => { isOld = true }
  }, [isSongOn, coverUrl, genre, waitingCover])
}
