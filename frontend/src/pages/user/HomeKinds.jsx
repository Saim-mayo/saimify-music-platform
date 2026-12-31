import { useState } from 'react'
import { SongRow } from '@/components/song'
import { PlayPause } from '@/components/ui'
import { getTrackId } from '@/domain/media'
import { usePlayerStore } from '@/store'

/**
 * All kinds of songs in the place of one: a tap on Punjabi shows the Punjabi songs. Before, every
 * kind had its own shelf, and the last one was two screens further down.
 */
export default function HomeKinds({ kinds }) {
  const [name, setName] = useState(kinds[0].name)
  const { playTrack } = usePlayerStore.getState()
  const kind = kinds.find((item) => item.name === name) || kinds[0]

  return (
    <section className="kinds" aria-label="Songs by kind">
      <div className="kinds-head">
        <button type="button" className="key key--play" onClick={() => playTrack(kind.songs[0], kind.songs, 0)} aria-label={`Play all of ${kind.name}`} title={`Play all of ${kind.name}`}><PlayPause /></button>
        {kinds.map((item) => (
          <button type="button" className="chip" key={item.name} aria-pressed={item === kind} onClick={() => setName(item.name)}>{item.name}</button>
        ))}
      </div>
      <ul className="song-strip" key={kind.name} aria-label={kind.name}>
        {kind.songs.map((song) => <SongRow key={getTrackId(song)} song={song} songs={kind.songs} />)}
      </ul>
    </section>
  )
}
