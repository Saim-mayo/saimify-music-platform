import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CollectionHead, CollectionSongs, CollectionWait, SongRow } from '@/components/song'
import { Icon, Sheet } from '@/components/ui'
import { getCoverUrl, getTrackId } from '@/domain/media'
import { PICTURES } from '@/domain/pictures'
import { LONGEST_NAME, SHORTEST_NAME } from '@/domain/playlistName'
import { usePlaylistData } from '@/features/user/usePlaylistData'
import { useAuthStore, useLikesStore } from '@/store'
import { isArtistApproved } from '@/utils/authValidation'
import { showToast } from '@/utils/toast'

const SHEET_MS = 280 // so long a sheet needs to go away

export default function PlaylistView() {
  const { playlistId } = useParams()
  const user = useAuthStore((state) => state.user)
  const { playlist, loading, error, retry, rename, changeCover, removeSong, removePlaylist } = usePlaylistData(playlistId)
  const [isSaving, setIsSaving] = useState(false)

  const isLiked = playlistId === 'liked'
  const songs = playlist?.songs || []
  // A song whose heart is taken away stays here, so a mistake can be taken back. It does not count any more.
  const count = useLikesStore(({ ids }) => (isLiked ? songs.filter((song) => ids.has(getTrackId(song))).length : songs.length))

  if (!playlist) return <CollectionWait type="playlist" isLiked={isLiked} loading={loading} error={error} retry={retry} />

  const from = { type: 'playlist', id: playlist._id, label: playlist.title }
  // Friends can open a public playlist by its link, but only the owner can change it.
  const isMine = !isLiked && playlist.user?._id === user?._id

  const saveCover = async (cover) => {
    setIsSaving(true)
    const problem = await changeCover(cover)
    setIsSaving(false)
    showToast(problem ? { message: problem, tone: 'error' } : { message: 'Cover changed.', tone: 'success' })
  }

  const takeOut = (song, leave) => {
    leave()
    // The menu belongs to the row of the song. The row waits until the menu has gone.
    setTimeout(async () => {
      const problem = await removeSong(song)
      if (problem) showToast({ message: problem, tone: 'error' })
    }, SHEET_MS)
  }

  return (
    <div className="content-shell">
      <CollectionHead from={from} coverUrl={playlist.coverUrl || getCoverUrl(songs[0])} source={playlist.coverUrl || isLiked ? null : songs[0]?.source} by={isLiked || isMine ? '' : playlist.user?.username} songs={songs} count={count} isLiked={isLiked} isSaving={isSaving}>
        {isMine ? <PlaylistMenu title={playlist.title} rename={rename} saveCover={saveCover} removePlaylist={removePlaylist} /> : null}
      </CollectionHead>

      {songs.length ? (
        <CollectionSongs songs={songs}>
          {(song) => (
            <SongRow key={getTrackId(song)} song={song} songs={songs} from={from}>
              {isMine ? (leave) => (
                <button type="button" className="menu-item" onClick={() => takeOut(song, leave)}>
                  <Icon name="trash" size={22} /><span>Remove from this playlist</span>
                </button>
              ) : null}
            </SongRow>
          )}
        </CollectionSongs>
      ) : (
        <div className="empty">
          <p>{isLiked ? 'Tap the heart of a song, and it waits for you here.' : 'This playlist has no songs yet.'}</p>
          <Link className="btn btn-primary" to="/search">Find songs</Link>
          {isMine && isArtistApproved(user) ? <Link className="btn btn-ghost" to="/artist">Open Artist Studio</Link> : null}
        </div>
      )}
    </div>
  )
}

/** The three dots of a playlist: what its owner can change. The songs have menus of their own. */
function PlaylistMenu({ title, rename, saveCover, removePlaylist }) {
  const navigate = useNavigate()
  const [step, setStep] = useState('') // '', 'menu', 'rename' or 'delete'
  const [name, setName] = useState('')
  const [problem, setProblem] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const button = useRef(null)
  const coverInput = useRef(null)

  const open = (next) => {
    setName(title)
    setProblem('')
    setStep(next)
  }

  const send = async (change, done) => {
    setIsBusy(true)
    const failure = await change()
    setIsBusy(false)
    setProblem(failure)
    if (!failure) done()
  }

  const pickCover = (event) => {
    const [cover] = event.target.files
    if (cover) saveCover(cover)
    event.target.value = '' // so the same picture can be chosen again
  }

  const leaveForLibrary = () => {
    navigate('/library', { replace: true }) // Back must not lead to a playlist that is gone
    showToast({ message: 'Playlist deleted.', tone: 'success' })
  }

  const question = `Delete “${title}”?`
  const heading = { menu: title, rename: 'Rename playlist', delete: question }[step]
  const head = step === 'menu' ? <div className="menu-song"><h2 dir="auto">{title}</h2></div> : (
    <>
      <button type="button" className="key" onClick={() => open('menu')} aria-label="Back to the menu"><Icon name="back" size={22} /></button>
      <h2 className="collection-question">{heading}</h2>
    </>
  )

  return (
    <>
      <button ref={button} type="button" className="key" onClick={() => open('menu')} aria-label="More for this playlist" aria-haspopup="dialog"><Icon name="more" size={24} /></button>
      <input ref={coverInput} type="file" accept={PICTURES} hidden onChange={pickCover} aria-label="New cover" />
      {step ? (
        <Sheet title={heading} head={head} near={button} onClose={() => setStep('')}>
          {(leave) => (
            <div className="sheet-step" key={step}>
              {step === 'menu' ? (
                <div className="menu">
                  <button type="button" className="menu-item" onClick={() => open('rename')}><Icon name="edit" size={22} /><span>Rename</span></button>
                  <button type="button" className="menu-item" onClick={() => { coverInput.current.click(); leave() }}><Icon name="image" size={22} /><span>Change cover</span></button>
                  <button type="button" className="menu-item is-danger" onClick={() => open('delete')}><Icon name="trash" size={22} /><span>Delete playlist</span></button>
                </div>
              ) : null}

              {step === 'rename' ? (
                <form className="sheet-form sheet-form--line" onSubmit={(event) => { event.preventDefault(); send(() => rename(name.trim()), leave) }}>
                  <input className="input" value={name} onChange={(event) => setName(event.target.value)} aria-label="Name of the playlist" maxLength={LONGEST_NAME} autoFocus autoComplete="off" enterKeyHint="done" />
                  <button type="submit" className="btn btn-primary" disabled={isBusy || name.trim().length < SHORTEST_NAME}>Save</button>
                </form>
              ) : null}

              {step === 'delete' ? (
                <div className="sheet-form">
                  <p className="note">The songs stay, only this list goes away.</p>
                  <button type="button" className="btn btn-danger" onClick={() => send(removePlaylist, leaveForLibrary)} disabled={isBusy}>Delete</button>
                  {/* The lowest place, where a second quick tap on "Delete playlist" lands. */}
                  <button type="button" className="btn btn-ghost" onClick={leave} autoFocus>Cancel</button>
                </div>
              ) : null}

              {problem ? <p className="sheet-note is-error" role="alert">{problem}</p> : null}
            </div>
          )}
        </Sheet>
      ) : null}
    </>
  )
}
