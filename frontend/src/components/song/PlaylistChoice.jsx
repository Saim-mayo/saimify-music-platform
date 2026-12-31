import { useState } from 'react'
import { Artwork, Icon } from '@/components/ui'
import usePlaylistChoice from '@/features/user/usePlaylistChoice'

const countSongs = (count) => `${count} ${count === 1 ? 'song' : 'songs'}`

/** All playlists of the user, for a sheet. One tap puts the song in, the next one takes it out. */
export default function PlaylistChoice({ songId }) {
  const { playlists, loading, busyId, error, hasSong, toggle, createWithSong } = usePlaylistChoice(songId)
  const [isNaming, setIsNaming] = useState(false)
  const [name, setName] = useState('')

  const create = async (event) => {
    event.preventDefault()
    if (!(await createWithSong(name.trim()))) return
    setIsNaming(false)
    setName('')
  }

  return (
    <div className="sheet-step">
      {error ? <p className="sheet-note is-error" role="alert">{error}</p> : null}
      <div className="menu">
        {isNaming ? null : (
          <button type="button" className="menu-item" onClick={() => setIsNaming(true)}>
            <span className="menu-plus"><Icon name="add" size={22} /></span>
            <span>New playlist</span>
          </button>
        )}
      </div>
      {isNaming ? (
        <form className="sheet-form sheet-form--line" onSubmit={create}>
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name of the playlist" aria-label="Name of the playlist" minLength={2} required autoFocus enterKeyHint="done" />
          <button type="submit" className="btn btn-primary" disabled={Boolean(busyId)}>Create</button>
        </form>
      ) : null}
      <ul className="menu" aria-busy={loading}>
        {playlists.map((playlist) => {
          const isIn = hasSong(playlist)
          return (
            <li key={playlist._id}>
              <button type="button" className={`menu-item${isIn ? ' is-on' : ''}`} onClick={() => toggle(playlist)} disabled={Boolean(busyId)} aria-pressed={isIn}>
                <Artwork item={{ ...playlist, coverUrl: playlist.coverUrl || playlist.songs?.[0]?.coverUrl }} size="small" className="menu-cover" />
                <span><strong dir="auto">{playlist.title}</strong><small>{countSongs(playlist.songs?.length || 0)}</small></span>
                <Icon name={isIn ? 'check' : 'add'} size={22} />
              </button>
            </li>
          )
        })}
      </ul>
      {loading ? <p className="sheet-note">Loading your playlists…</p> : null}
    </div>
  )
}
