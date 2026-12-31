import { useParams } from 'react-router-dom'
import { CollectionHead, CollectionSongs, CollectionWait, SongRow } from '@/components/song'
import { getArtistName, getCoverUrl, getTrackId } from '@/domain/media'
import { useAlbumData } from '@/features/user/useAlbumData'

export default function AlbumDetail() {
  const { albumId } = useParams()
  const { album, loading, error, retry } = useAlbumData(albumId)

  if (!album) return <CollectionWait type="album" loading={loading} error={error} retry={retry} />

  const songs = album.musics
  const from = { type: 'album', id: album._id, label: album.title }
  // The album has the cover already, so its songs only have a number. A video needs its own cover (rule of YouTube).
  const hasVideos = songs.some((song) => song.source === 'youtube')

  return (
    <div className="content-shell">
      <CollectionHead from={from} coverUrl={album.coverUrl || getCoverUrl(songs[0])} genre={album.genre} by={getArtistName(album)} songs={songs} />
      {songs.length ? (
        <CollectionSongs songs={songs}>
          {(song, i) => <SongRow key={getTrackId(song)} song={song} songs={songs} from={from} number={hasVideos ? 0 : i + 1} />}
        </CollectionSongs>
      ) : <div className="empty"><p>This album has no songs yet.</p></div>}
    </div>
  )
}
