import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { SongRow } from '@/components/song'
import { PlayPause } from '@/components/ui'
import { getTrackId } from '@/domain/media'
import { useHomeStore, usePlayerStore } from '@/store'

const MOST = 11 // and the way to all of them: four columns of three on a phone
const FEWEST = 3

/**
 * All kinds of songs in the place of one: a tap on Punjabi shows the Punjabi songs. Before, every
 * kind had its own shelf, and the last one was two screens further down.
 * A kind has a name, songs and the address of all its songs. uploads: the free songs, they have a genre too.
 */
export default function HomeKinds({ kinds, uploads }) {
  const name = useHomeStore((state) => state.kind)
  const { playTrack } = usePlayerStore.getState()
  const kind = kinds.find((item) => item.name === name) || kinds[0]
  const { songs, free, address } = kind
  // The ones that stand in another place of Home too are at the end, so a small kind does not show them again.
  const shown = address ? songs.slice(0, Math.min(MOST, Math.max(FEWEST, free))) : songs
  const count = songs.length + uploads.filter((song) => song.genre === kind.name).length
  const row = useRef(null)

  // Whoever comes back to Home sees the chosen kind. On a phone it can stand far to the right.
  useLayoutEffect(() => {
    const chip = row.current.querySelector('[aria-pressed="true"]')
    row.current.scrollLeft = chip.offsetLeft - row.current.offsetLeft - (row.current.clientWidth - chip.offsetWidth) / 2
  }, [])

  return (
    <section className="kinds" aria-label="Songs by kind">
      <div className="kinds-head" ref={row}>
        <button type="button" className="key key--play" onClick={() => playTrack(songs[0], songs, 0)} aria-label={`Play all of ${kind.name}`} title={`Play all of ${kind.name}`}><PlayPause /></button>
        {kinds.map((item) => (
          <button type="button" className="chip" key={item.name} aria-pressed={item === kind} onClick={() => useHomeStore.setState({ kind: item.name })}>{item.name}</button>
        ))}
      </div>
      <div className="kinds-songs" key={kind.name}>
        <ul className="song-strip" aria-label={kind.name}>
          {shown.map((song) => <SongRow key={getTrackId(song)} song={song} songs={songs} />)}
          {address && count > shown.length ? <li className="kinds-all"><Link className="btn btn-ghost" to={address}>All {count} {kind.name} songs</Link></li> : null}
        </ul>
      </div>
    </section>
  )
}
