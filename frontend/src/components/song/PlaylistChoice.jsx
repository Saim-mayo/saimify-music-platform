import { useState } from 'react'
import { Artwork, Icon, YouTubeSign } from '@/components/ui'
import { LONGEST_NAME, SHORTEST_NAME } from '@/domain/playlistName'
import usePlaylistChoice from '@/features/user/usePlaylistChoice'
import { hasWords } from '@/utils/findWords'

const MANY = 8 // a longer list gets a search field, like the library

const countSongs = (count) => `${count} ${count === 1 ? 'song' : 'songs'}`

/** All playlists of the user, for a sheet. One tap puts the song in, the next one takes it out. */
export default function PlaylistChoice({ songId }) {
  const { playlists, loading, busyId, error, hasSong, toggle, createWithSong } = usePlaylistChoice(songId)
  const [isNaming, setIsNaming] = useState(false)
  const [name, setName] = useState('')
  const [words, setWords] = useState('')
  const shown = playlists.filter(({ title }) => hasWords(title, words.trim()))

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
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name of the playlist" aria-label="Name of the playlist" minLength={SHORTEST_NAME} maxLength={LONGEST_NAME} required autoFocus enterKeyHint="done" />
          <button type="submit" className="btn btn-primary" disabled={Boolean(busyId)}>Create</button>
        </form>
      ) : null}
      {playlists.length > MANY ? (
        <div className="sheet-form">
          <input className="input" type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Search your playlists" aria-label="Search your playlists" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck="false" enterKeyHint="search" />
        </div>
      ) : null}
      {words.trim() && !shown.length ? <p className="sheet-note" role="status">No playlist with these words.</p> : null}
      <ul className="menu" aria-busy={loading}>
        {shown.map((playlist) => {
          const isIn = hasSong(playlist)
          return (
            <li key={playlist._id}>
              <button type="button" className={`menu-item${isIn ? ' is-on' : ''}`} onClick={() => toggle(playlist)} disabled={Boolean(busyId)} aria-pressed={isIn}>
                <Artwork item={{ ...playlist, coverUrl: playlist.coverUrl || playlist.songs?.[0]?.coverUrl }} size="small" className="menu-cover" />
                <span><strong dir="auto">{playlist.title}</strong><small><YouTubeSign source={playlist.coverUrl ? null : playlist.songs?.[0]?.source} />{countSongs(playlist.songs?.length || 0)}</small></span>
                <Icon name={isIn ? 'check' : 'add'} size={22} />
              </button>
            </li>
          )
        })}
      </ul>
      {loading && !playlists.length ? (
        <div className="menu" role="status" aria-label="Loading your playlists">
          {[1, 2, 3, 4].map((row) => <span className="ghost ghost-row" key={row} />)}
        </div>
      ) : null}
    </div>
  )
}
