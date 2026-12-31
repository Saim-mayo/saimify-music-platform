import { Artwork } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import LikeButton from './LikeButton'
import SongMenu from './SongMenu'
import SongName from './SongName'
import useSong from './useSong'

/**
 * One song in a list. A tap plays it, everything else is behind the three dots.
 * number: shown in place of the cover, for the songs of an album. children: more lines for the menu.
 */
export default function SongRow({ song, songs, from, number, note, children }) {
  const { isNow, isPlaying, play } = useSong(song, songs, from)
  const artist = getArtistName(song)
  const title = song.title || 'Untitled track'

  return (
    <li className={`song-row${isNow ? ' is-now' : ''}${isPlaying ? ' is-playing' : ''}`}>
      <button type="button" className="song-hit" onClick={play} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${title} by ${artist}`}>
        {number ? <span className="song-number">{number}</span> : <Artwork item={song} className="song-cover" />}
        <SongName title={title} note={note || artist} source={song.source} />
      </button>
      <LikeButton song={song} />
      <SongMenu song={song}>{children}</SongMenu>
    </li>
  )
}
