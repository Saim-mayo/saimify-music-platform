import { useState } from 'react'
import { Artwork, Icon, Sheet } from '@/components/ui'
import { useAuthStore } from '@/store'
import useArtistContent from '@/features/artist/useArtistContent'
import { showToast } from '@/utils/toast'
import ReleaseSheet from './ReleaseSheet'
import { CoverAndTitle, GenreAndVisibility, SongFile, StudioForm } from './StudioForm'
import { useDraft, useSending, VISIBILITY } from './studio'

const SHOWN = 6
const NEW_SONG = { music: null, cover: null, title: '', genre: '', premiumOnly: false, allowDownload: true }
const NEW_ALBUM = { cover: null, title: '', genre: '', songs: [] }

const say = (message) => showToast({ message, tone: 'success' })

// What both kinds of a new release send in the same way.
const formOf = ({ title, genre, visibility, cover }) => {
  const form = new FormData()
  form.append('title', title)
  if (genre) form.append('genre', genre)
  form.append('visibility', visibility)
  if (cover) form.append('cover', cover.file)
  return form
}

const countText = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

const songText = ({ visibility = 'public', premiumOnly, playCount = 0 }) => [VISIBILITY[visibility]?.name, premiumOnly ? 'Premium only' : '', countText(playCount, 'play')].filter(Boolean).join(' · ')
const albumText = ({ visibility = 'public', musics = [] }) => [VISIBILITY[visibility]?.name, countText(musics.length, 'song')].filter(Boolean).join(' · ')

/** Songs or albums of the artist. A tap on one opens it to change it. */
function Releases({ title, items, textOf, onOpen, children }) {
  const [isAll, setIsAll] = useState(false)

  return (
    <section>
      <div className="studio-head">
        <h2>{title}</h2>
        {items.length > SHOWN ? <button type="button" className="chip chip--quiet" onClick={() => setIsAll(!isAll)} aria-expanded={isAll}>{isAll ? 'Show less' : `Show all ${items.length}`}</button> : null}
      </div>
      <ul className="menu">
        {items.slice(0, isAll ? items.length : SHOWN).map((item) => (
          <li key={item._id}>
            <button type="button" className="menu-item" onClick={() => onOpen(item)} aria-haspopup="dialog" title={item.title}>
              <Artwork item={item} size="compact" />
              <span><strong dir="auto">{item.title}</strong><small>{textOf(item)}</small></span>
              <Icon name="edit" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {items.length ? null : children}
    </section>
  )
}

export default function ArtistUpload() {
  const user = useAuthStore((state) => state.user)
  const { songs, albums, loading, error, reload, uploadTrack, createAlbum, editSong, removeSong, editAlbum, removeAlbum } = useArtistContent(String(user?._id || user?.id || ''))
  const [open, setOpen] = useState('') // '', 'song' or 'album': the form for a new one
  const [chosen, setChosen] = useState(null) // { kind, item } of the release that is changed
  const visibility = user?.isDemo ? 'private' : 'public'
  const [song, changeSong, clearSong] = useDraft({ ...NEW_SONG, visibility })
  const [album, changeAlbum, clearAlbum] = useDraft({ ...NEW_ALBUM, visibility })
  const [percent, setPercent] = useState(0)
  // Somebody may have deleted a song that was already chosen for the album.
  const albumSongs = album.songs.filter((id) => songs.some(({ _id }) => _id === id))

  const uploading = useSending(async () => {
    const form = formOf(song)
    form.append('music', song.music)
    form.append('premiumOnly', String(song.premiumOnly))
    form.append('allowDownload', String(song.allowDownload))
    setPercent(0)
    await uploadTrack(form, ({ loaded, total }) => { if (total) setPercent(Math.round((loaded / total) * 100)) })
    say('Song uploaded.')
    clearSong()
    reload()
  })

  const creating = useSending(async () => {
    const form = formOf(album)
    form.append('musics', JSON.stringify(albumSongs))
    await createAlbum(form)
    say('Album created.')
    clearAlbum()
    reload()
  })

  // Every change ends in the same way: a message, and the lists as the server has them now.
  const then = (work, message) => async (...values) => {
    await work(...values)
    say(message)
    reload()
  }
  const changes = {
    song: { save: then(editSong, 'Song saved.'), remove: then(removeSong, 'Song deleted.') },
    album: { save: then(editAlbum, 'Album saved.'), remove: then(removeAlbum, 'Album deleted.') },
  }

  const close = () => setOpen('')
  const toggleSong = (id) => changeAlbum({ songs: albumSongs.includes(id) ? albumSongs.filter((one) => one !== id) : [...albumSongs, id] })
  // At 100 % the file is with our server, which still brings it to the storage.
  const uploadText = percent < 100 ? `Uploading ${percent} %` : 'Almost done…'
  const isEmpty = !songs.length && !albums.length

  const uploadButton = (
    <button type="button" className="btn btn-primary" onClick={() => setOpen('song')} aria-haspopup="dialog">
      {uploading.isBusy ? uploadText : <><Icon name="add" size={20} />Upload song</>}
    </button>
  )

  return (
    <div className="content-shell studio">
      {error ? (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
        </div>
      ) : null}
      {/* The form is closed, so its error is shown here. */}
      {uploading.problem && !open ? (
        <div className="error-banner" role="alert">
          <span>{uploading.problem}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={() => setOpen('song')}>Open the form</button>
        </div>
      ) : null}

      {isEmpty && !loading && !error ? (
        <div className="empty">
          <h2>No songs yet</h2>
          <p>Upload your first song. Later you can put your songs into an album.</p>
          {uploadButton}
        </div>
      ) : (
        <div className="studio-keys">
          {uploadButton}
          <button type="button" className="btn btn-ghost" onClick={() => setOpen('album')} disabled={!songs.length} aria-haspopup="dialog">New album</button>
        </div>
      )}

      {isEmpty && loading ? (
        <div role="status" aria-label="Loading your releases">
          {[1, 2, 3].map((row) => <span className="ghost ghost-row" key={row} />)}
        </div>
      ) : null}
      {isEmpty ? null : (
        <div className="studio-lists">
          <Releases title="Songs" items={songs} textOf={songText} onOpen={(item) => setChosen({ kind: 'song', item })}><p className="note">No songs yet.</p></Releases>
          <Releases title="Albums" items={albums} textOf={albumText} onOpen={(item) => setChosen({ kind: 'album', item })}><p className="note">No albums yet.</p></Releases>
        </div>
      )}

      {open === 'song' ? (
        <Sheet title="Upload a song" onClose={close}>
          {(leave) => (
            <StudioForm sending={uploading} label="Upload" busyLabel={uploadText} leave={leave}>
              <SongFile file={song.music} onChange={(music) => changeSong({ music })} />
              <CoverAndTitle kind="song" draft={song} onChange={changeSong} />
              <GenreAndVisibility kind="song" draft={song} onChange={changeSong} />
              <div className="studio-checks">
                <label><input type="checkbox" checked={song.allowDownload} onChange={(event) => changeSong({ allowDownload: event.target.checked })} />Allow download</label>
                <label><input type="checkbox" checked={song.premiumOnly} onChange={(event) => changeSong({ premiumOnly: event.target.checked })} />Premium only</label>
              </div>
              {uploading.isBusy ? <progress value={percent} max="100" aria-label="Upload" /> : null}
            </StudioForm>
          )}
        </Sheet>
      ) : null}

      {open === 'album' ? (
        <Sheet title="New album" onClose={close}>
          {(leave) => (
            <StudioForm sending={creating} label={albumSongs.length ? `Create with ${countText(albumSongs.length, 'song')}` : 'Choose the songs'} busyLabel="Creating…" isReady={albumSongs.length > 0} leave={leave}>
              <CoverAndTitle kind="album" draft={album} onChange={changeAlbum} />
              <GenreAndVisibility kind="album" draft={album} onChange={changeAlbum} />
              <fieldset className="studio-songs">
                <legend>Songs</legend>
                {songs.map((item) => (
                  <label key={item._id} title={item.title}>
                    <input type="checkbox" checked={albumSongs.includes(item._id)} onChange={() => toggleSong(item._id)} />
                    <span dir="auto">{item.title}</span>
                  </label>
                ))}
              </fieldset>
            </StudioForm>
          )}
        </Sheet>
      ) : null}

      {chosen ? <ReleaseSheet {...chosen} {...changes[chosen.kind]} onClose={() => setChosen(null)} /> : null}
    </div>
  )
}
