import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Shelf, SongCard, SongName, usePlayAll } from '@/components/song'
import { Artwork, Icon, PlayPause } from '@/components/ui'
import { getArtistName, getTrackId } from '@/domain/media'
import { sortUploads } from './homeShelves'

/**
 * Music that goes on when the phone is locked. A video of YouTube must not do that. It is something the app can do and
 * no kind of music, so it does not stand between Pakistani and Punjabi.
 */
export default function HomeBackground({ songs, albums }) {
  const uploads = useMemo(() => sortUploads(songs, albums), [songs, albums])

  return (
    <Shelf
      title="Background play"
      icon="moon"
      action={<Link className="btn btn-ghost btn-compact" to="/library?show=files">Add your files</Link>}
      // A new tab: a change of the page here would stop the music.
      note={<>Goes on when the screen is off or another app is open. <a href="/credits.html" target="_blank" rel="noreferrer">Artists and licences</a></>}
    >
      {uploads.albums.map((album) => <AlbumCard key={album._id} album={album} />)}
      {uploads.singles.map((song) => <SongCard key={getTrackId(song)} song={song} songs={uploads.singles} />)}
    </Shelf>
  )
}

/** A tap on the cover plays the album, a tap on its name opens it. */
function AlbumCard({ album }) {
  const title = album.title || 'Untitled'
  const artist = getArtistName(album)
  const { isNow, isPlaying, play } = usePlayAll(album.songs, { type: 'album', id: album._id, label: title })

  return (
    <article className={`album-tile${isNow ? ' is-now' : ''}${isPlaying ? ' is-playing' : ''}`}>
      <button type="button" onClick={play} aria-label={`${isPlaying ? 'Pause' : 'Play'} the album ${title} by ${artist}`}>
        <Artwork item={album} className="album-cover" />
        <span className="album-play"><PlayPause isPlaying={isPlaying} /></span>
      </button>
      <Link to={`/albums/${encodeURIComponent(album._id)}`}>
        <SongName title={title} note={artist} />
        <Icon name="forward" size={18} />
      </Link>
    </article>
  )
}
