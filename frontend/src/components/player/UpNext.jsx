import { Fragment } from 'react'
import { SongName } from '@/components/song'
import { Artwork, Icon } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import { usePlayerStore } from '@/store'

const SHOWN = 30

/** The songs after the current one. A tap plays from there, the cross takes a song out. */
export default function UpNext({ className = '' }) {
  const queue = usePlayerStore((state) => state.queue)
  const currentIndex = usePlayerStore((state) => state.currentIndex)
  const isShuffled = usePlayerStore((state) => state.shuffleEnabled)
  const wanted = usePlayerStore((state) => state.wanted)
  const { playTrack, removeFromQueue } = usePlayerStore.getState()

  // Shuffle picks from the whole queue, also a song that stands before. The songs that were added by hand come first.
  const places = queue.map((song, index) => ({ song, index }))
  const others = places.filter(({ index }) => (isShuffled ? index !== currentIndex : index > currentIndex))
  const first = isShuffled ? wanted.flatMap((id) => others.filter(({ song }) => song._id === id)) : []
  const lists = [
    { title: 'Up next', songs: isShuffled ? first : others.slice(0, SHOWN) },
    // Shuffle picks the next song when it is needed, so nobody knows the order yet.
    { title: 'Shuffled from these', songs: isShuffled ? others.filter((place) => !first.includes(place)).slice(0, SHOWN) : [] },
  ].filter(({ songs }) => songs.length)
  if (!lists.length) return null

  return (
    <section className={`song-list ${className}`.trim()} aria-label="Up next">
      {lists.map(({ title, songs }) => (
        <Fragment key={title}>
          <h2>{title}</h2>
          <ul>
            {songs.map(({ song, index }) => {
              const artist = getArtistName(song)
              return (
                <li className="song-row" key={`${index}-${song._id}`}>
                  <button type="button" className="song-hit" onClick={() => playTrack(song, queue, index, usePlayerStore.getState().playbackContext)} aria-label={`Play ${song.title} by ${artist}`}>
                    <Artwork item={song} className="song-cover" />
                    <SongName title={song.title} note={artist} source={song.source} />
                  </button>
                  <button type="button" className="key" onClick={() => removeFromQueue(song._id).catch(() => {})} aria-label={`Remove ${song.title} from the queue`} title="Remove from the queue">
                    <Icon name="close" size={18} />
                  </button>
                </li>
              )
            })}
          </ul>
        </Fragment>
      ))}
    </section>
  )
}
