import { useEffect, useState } from 'react'
import { SongRow } from '@/components/song'
import { Icon } from '@/components/ui'
import { getArtistName, isLocalTrack } from '@/domain/media'
import useUserActions from '@/features/user/useUserActions'
import { usePlayerStore } from '@/store'
import { showToast } from '@/utils/toast'
import UpNext from './UpNext'

const getArtistId = ({ artist, artistId }) => (typeof artist === 'object' ? artist?._id || artist?.id : artist) || artistId || null

const formatDate = (value) => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

/** What the stage has no room for: more keys, the queue, more songs of the artist, facts. */
export default function PlayerExtras({ track, onAddToPlaylist }) {
  const isStageOpen = usePlayerStore((state) => state.isStageOpen)
  const isRepeated = usePlayerStore((state) => state.repeatEnabled)
  const queue = usePlayerStore((state) => state.queue)
  const currentIndex = usePlayerStore((state) => state.currentIndex)
  const isShuffled = usePlayerStore((state) => state.shuffleEnabled)
  const isLast = usePlayerStore((state) => (
    state.currentIndex + 1 >= state.queue.length && !state.repeatEnabled && !(state.shuffleEnabled && state.queue.length > 1)
  ))
  const { skipBy, toggleRepeat } = usePlayerStore.getState()
  const { downloadSong, getSongsByArtist } = useUserActions()
  const [artistSongs, setArtistSongs] = useState([])

  const trackId = track._id
  // All videos belong to one account of Saimify, so "More by" would be wrong.
  const isVideo = track.source === 'youtube'
  const isLocal = isLocalTrack(track)
  const artistId = isVideo ? null : getArtistId(track)

  useEffect(() => {
    let isOld = false
    const load = artistId ? getSongsByArtist(artistId) : Promise.resolve(null)
    load
      .then((data) => { if (!isOld) setArtistSongs((data?.songs || []).filter((song) => song?._id && song.title)) })
      .catch(() => { if (!isOld) setArtistSongs([]) })
    return () => { isOld = true }
  }, [artistId, getSongsByArtist])

  const download = async () => {
    try {
      const blob = await downloadSong(trackId)
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${track.title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')}.mp3`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      showToast({ message: 'Download started.', tone: 'success' })
    } catch (error) {
      const message = error?.response?.status === 403
        ? 'Downloads require a Pro plan or are not enabled for this song.'
        : 'Unable to download this song right now.'
      showToast({ message, tone: 'error' })
    }
  }

  // Without the ones that "Up next" shows. They belong to an account, and its name is not always the singer.
  const coming = isShuffled ? queue : queue.slice(currentIndex + 1)
  const otherSongs = artistSongs.filter((song) => song._id !== trackId && !coming.some(({ _id }) => _id === song._id))
  const more = `More by ${otherSongs[0]?.artist?.username || getArtistName(track)}`

  return (
    <>
      <div className="player-extras">
        {isStageOpen ? (
          <>
            {/* A laptop has these keys in the stage. */}
            <button type="button" className="btn btn-ghost phone-only" onClick={() => skipBy(-10)} aria-label="Rewind 10 seconds">-10 s</button>
            <button type="button" className="btn btn-ghost phone-only" onClick={() => skipBy(30)} aria-label="Skip forward 30 seconds">+30 s</button>
            <button type="button" className={`btn btn-ghost phone-only${isRepeated ? ' is-on' : ''}`} onClick={toggleRepeat} aria-pressed={isRepeated}><Icon name="repeat" size={18} /> Repeat</button>
          </>
        ) : null}
        {isLocal ? null : <button type="button" className="btn btn-ghost" onClick={onAddToPlaylist}><Icon name="add" size={18} /> Add to playlist</button>}
        {isVideo || isLocal ? null : (
          <button type="button" className="btn btn-ghost" onClick={download} disabled={track.allowDownload === false}><Icon name="download" size={18} /> Download</button>
        )}
      </div>

      <UpNext />
      {isLast ? <p className="note">Nothing comes after this song.{isLocal ? null : ' “Add to queue” puts one here.'}</p> : null}

      {otherSongs.length ? (
        <section className="song-list" aria-label={more}>
          <h2>{more}</h2>
          <ul>
            {otherSongs.map((song) => <SongRow key={song._id} song={song} songs={artistSongs} from={{ label: more, type: 'artist' }} />)}
          </ul>
        </section>
      ) : null}

      <dl className="player-facts">
        {track.playCount >= 0 ? <div><dt>Plays</dt><dd>{track.playCount}</dd></div> : null}
        {track.createdAt && !isVideo ? <div><dt>Added</dt><dd>{formatDate(track.createdAt)}</dd></div> : null}
        {track.label || track.copyright ? <div><dt>Label</dt><dd>{track.label || track.copyright}</dd></div> : null}
      </dl>
    </>
  )
}
