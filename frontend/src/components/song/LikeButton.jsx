import { useEffect, useRef } from 'react'
import { Icon } from '@/components/ui'
import { getTrackId, isLocalTrack } from '@/domain/media'
import { useLikesStore } from '@/store'
import { DRAWER, isCalm } from '@/utils/motion'

/** The heart of a song. A like jumps once, taking it away is quiet. */
export default function LikeButton({ song }) {
  const songId = getTrackId(song)
  const isLiked = useLikesStore((state) => state.ids.has(songId))
  const { load, toggle } = useLikesStore.getState()
  const heart = useRef(null)

  useEffect(() => { load() }, [load])

  if (isLocalTrack(song)) return null

  const press = () => {
    if (!isLiked && !isCalm()) {
      heart.current?.animate?.([{ scale: 1 }, { scale: 0.8, offset: 0.25 }, { scale: 1.22, offset: 0.6 }, { scale: 1 }], { duration: 380, easing: DRAWER })
    }
    toggle(songId)
  }

  const label = isLiked ? 'Remove from library' : 'Add to library'

  return (
    <button type="button" className={`key like${isLiked ? ' is-on' : ''}`} onClick={press} aria-label={label} title={label}>
      <span ref={heart}><Icon name="heart" size={24} /></span>
    </button>
  )
}
