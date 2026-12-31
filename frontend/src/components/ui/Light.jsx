import { usePlayerStore } from '@/store'
import { mountLight } from '@/utils/roomLight'

/** The light of the song. The colours come from utils/roomLight.js, the look from styles/base.css. */
export default function Light() {
  const isPlaying = usePlayerStore((state) => state.isPlaying)

  return (
    <div className={`light${isPlaying ? ' is-playing' : ''}`} aria-hidden="true" ref={mountLight}>
      <i />
      <i />
    </div>
  )
}
