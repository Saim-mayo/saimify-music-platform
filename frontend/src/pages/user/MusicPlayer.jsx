import { useState } from 'react'
import { Link } from 'react-router-dom'
import PlayerExtras from '@/components/player/PlayerExtras'
import { PlaylistChoice } from '@/components/song'
import { Artwork, PlayPause, Sheet, YouTubeSign } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import { usePlayerStore } from '@/store'

/** The song that plays, with all that belongs to it. On a phone the same comes in a sheet. */
export default function MusicPlayer() {
  const track = usePlayerStore((state) => state.currentTrack)
  const isStageOpen = usePlayerStore((state) => state.isStageOpen)
  const { togglePlay } = usePlayerStore.getState()
  const [choiceFor, setChoiceFor] = useState('')

  if (!track) {
    return (
      <div className="content-shell empty">
        <h2>Nothing is playing</h2>
        <p>Choose a song and it plays here.</p>
        <Link className="btn btn-primary" to="/home">Find a song</Link>
      </div>
    )
  }

  return (
    <div className="content-shell player-page">
      {isStageOpen ? null : (
        <section className="player-start">
          <Artwork key={track._id} item={track} size="large" className="song-cover" />
          <div>
            <h2 dir="auto">{track.title}</h2>
            <p className="note"><YouTubeSign source={track.source} />{getArtistName(track)}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={togglePlay}><PlayPause /> Play</button>
        </section>
      )}
      <PlayerExtras track={track} onAddToPlaylist={() => setChoiceFor(track._id)} />
      {choiceFor ? (
        <Sheet title="Add to playlist" onClose={() => setChoiceFor('')}><PlaylistChoice songId={choiceFor} /></Sheet>
      ) : null}
    </div>
  )
}
