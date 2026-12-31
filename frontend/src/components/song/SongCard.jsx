import { Artwork } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import SongMenu from './SongMenu'
import SongName from './SongName'
import useSong from './useSong'

/** One song in a row that moves sideways. Nothing lies on the picture (rule of YouTube). */
export default function SongCard({ song, songs, from }) {
  const { isNow, isPlaying, play } = useSong(song, songs, from)
  const artist = getArtistName(song)
  const title = song.title || 'Untitled track'

  return (
    <article className={`song-tile${isNow ? ' is-now' : ''}${isPlaying ? ' is-playing' : ''}`}>
      <button type="button" className="song-hit" onClick={play} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${title} by ${artist}`}>
        <Artwork item={song} className="song-cover" />
        <SongName title={title} note={artist} source={song.source} />
      </button>
      <SongMenu song={song} />
    </article>
  )
}
