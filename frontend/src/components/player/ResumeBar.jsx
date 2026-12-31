import { Link, useLocation } from 'react-router-dom'
import { Icon, PlayPause } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { stopPlayback } from './stopPlayback'

/** The last song, from the saved queue or after its video was closed. It waits here until it is played. */
export default function ResumeBar({ track }) {
  const togglePlay = usePlayerStore((state) => state.togglePlay)
  const { pathname } = useLocation()

  return (
    <section className="resume-bar" aria-label="Continue listening">
      <button type="button" className="key key--play" onClick={togglePlay} aria-label="Play track" title="Play track"><PlayPause /></button>
      <Link className="stage-name" to="/player" state={{ from: pathname }}>
        <strong title={track.title} dir="auto">{track.title}</strong>
        <span>{getArtistName(track)}</span>
      </Link>
      <button type="button" className="key" onClick={stopPlayback} aria-label="Close player" title="Close player"><Icon name="close" size={22} /></button>
    </section>
  )
}
