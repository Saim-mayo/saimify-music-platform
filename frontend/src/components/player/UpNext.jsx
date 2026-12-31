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
  const { playTrack, removeFromQueue } = usePlayerStore.getState()

  // Shuffle picks from the whole queue, also a song that stands before.
  const next = queue
    .map((song, index) => ({ song, index }))
    .filter(({ index }) => (isShuffled ? index !== currentIndex : index > currentIndex))
    .slice(0, SHOWN)
  if (!next.length) return null

  return (
    <section className={`song-list ${className}`.trim()} aria-label="Up next">
      {/* Shuffle picks the next song when it is needed, so nobody knows the order yet. */}
      <h2>{isShuffled ? 'Shuffled from these' : 'Up next'}</h2>
      <ul>
        {next.map(({ song, index }) => {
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
    </section>
  )
}
