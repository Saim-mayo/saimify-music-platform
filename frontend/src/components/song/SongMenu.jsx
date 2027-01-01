import { useRef, useState } from 'react'
import { Artwork, Icon, Sheet, YouTubeSign } from '@/components/ui'
import { getArtistName, getTrackId, isLocalTrack } from '@/domain/media'
import { useLikesStore, usePlayerStore } from '@/store'
import { dispatchErrorToast, showToast } from '@/utils/toast'
import PlaylistChoice from './PlaylistChoice'

const addToQueue = async (songId) => {
  const { currentTrack, enqueueTrack } = usePlayerStore.getState()
  if (currentTrack?._id === songId) {
    showToast({ message: 'This song is in the player already.' })
    return
  }
  try {
    await enqueueTrack(songId)
    showToast({ message: 'Added to queue.', tone: 'success' })
  } catch (error) {
    dispatchErrorToast(error, 'Unable to add to queue.')
  }
}

/** The three dots of a song: everything but playing. children: more lines, only for this place. */
export default function SongMenu({ song, children }) {
  const [step, setStep] = useState('') // '', 'menu' or 'playlists'
  const button = useRef(null)
  const songId = getTrackId(song)
  const isLiked = useLikesStore((state) => state.ids.has(songId))
  const title = song.title || 'Untitled track'
  const isMenu = step === 'menu'

  const head = isMenu ? (
    <>
      <Artwork item={song} size="small" className="menu-cover" />
      <div className="menu-song"><h2 dir="auto">{title}</h2><p className="note"><YouTubeSign source={song.source} />{getArtistName(song)}</p></div>
    </>
  ) : (
    <>
      <button type="button" className="key" onClick={() => setStep('menu')} aria-label="Back to the menu"><Icon name="back" size={22} /></button>
      <h2>Add to playlist</h2>
    </>
  )

  return (
    <>
      <button ref={button} type="button" className="key song-more" onClick={() => { useLikesStore.getState().load(); setStep('menu') }} aria-label={`More for ${title}`} aria-haspopup="dialog">
        <Icon name="more" size={22} />
      </button>
      {step ? (
        <Sheet title={isMenu ? title : 'Add to playlist'} head={head} near={button} onClose={() => setStep('')}>
          {(leave) => (isMenu ? (
            <div className="menu">
              {isLocalTrack(song) ? null : (
                <>
                  <button type="button" className={`menu-item like${isLiked ? ' is-on' : ''}`} onClick={() => { useLikesStore.getState().toggle(songId); leave() }}>
                    <Icon name="heart" size={22} /><span>{isLiked ? 'Remove from library' : 'Add to library'}</span>
                  </button>
                  <button type="button" className="menu-item" onClick={() => setStep('playlists')}>
                    <Icon name="add" size={22} /><span>Add to playlist</span><Icon name="forward" size={18} />
                  </button>
                  <button type="button" className="menu-item" onClick={() => { addToQueue(songId); leave() }}>
                    <Icon name="queue" size={22} /><span>Add to queue</span>
                  </button>
                </>
              )}
              {typeof children === 'function' ? children(leave) : children}
            </div>
          ) : <PlaylistChoice songId={songId} />)}
        </Sheet>
      ) : null}
    </>
  )
}
