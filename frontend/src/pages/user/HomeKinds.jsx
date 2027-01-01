import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SongRow } from '@/components/song'
import { PlayPause } from '@/components/ui'
import { getTrackId } from '@/domain/media'
import { usePlayerStore } from '@/store'

const FIRST_SONGS = 12

/**
 * All kinds of songs in the place of one: a tap on Punjabi shows the Punjabi songs. Before, every
 * kind had its own shelf, and the last one was two screens further down.
 * A kind has a name, songs and the address of all its songs.
 */
export default function HomeKinds({ kinds }) {
  const [name, setName] = useState('') // nothing was tapped: the first kind, also when more of them arrive later
  const { playTrack } = usePlayerStore.getState()
  const kind = kinds.find((item) => item.name === name) || kinds[0]
  const { songs, address } = kind
  const isLong = address && songs.length > FIRST_SONGS

  return (
    <section className="kinds" aria-label="Songs by kind">
      <div className="kinds-head">
        <button type="button" className="key key--play" onClick={() => playTrack(songs[0], songs, 0)} aria-label={`Play all of ${kind.name}`} title={`Play all of ${kind.name}`}><PlayPause /></button>
        {kinds.map((item) => (
          <button type="button" className="chip" key={item.name} aria-pressed={item === kind} onClick={() => setName(item.name)}>{item.name}</button>
        ))}
      </div>
      <div className="kinds-songs" key={kind.name}>
        <ul className="song-strip" aria-label={kind.name}>
          {(isLong ? songs.slice(0, FIRST_SONGS) : songs).map((song) => <SongRow key={getTrackId(song)} song={song} songs={songs} />)}
          {isLong ? <li className="kinds-all"><Link className="btn btn-ghost" to={address}>All {songs.length} {kind.name} songs</Link></li> : null}
        </ul>
      </div>
    </section>
  )
}
