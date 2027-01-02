import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { SongName, SongRow, usePlayAll } from '@/components/song'
import { Artwork, Icon, PlayPause, Sheet, YouTubeSign } from '@/components/ui'
import { runtime } from '@/config/runtime'
import { getArtistName, getCoverUrl, getTrackId } from '@/domain/media'
import { PICTURES } from '@/domain/pictures'
import { LONGEST_NAME, SHORTEST_NAME } from '@/domain/playlistName'
import MyFiles, { AddFiles, FileMenu } from './MyFiles'
import useLibraryData from '@/features/library/useLibraryData'
import useLocalStorageState from '@/hooks/useLocalStorageState'
import { useAuthStore, useLocalSongsStore } from '@/store'
import { isArtistApproved } from '@/utils/authValidation'
import { hasWords } from '@/utils/findWords'
import { showToast } from '@/utils/toast'

const FILES = 'files' // songs that lie on this device only
const LIKED = 'liked' // the liked songs are a playlist too, at /playlists/liked
const MANY = 8 // a longer list gets a search field

const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

const countSongs = (count) => (count ? `${count} ${count === 1 ? 'song' : 'songs'}` : 'No songs yet')

// The liked songs stay on top, also from A to Z.
const sortByName = (list) => [...list].sort((a, b) => (b._id === LIKED) - (a._id === LIKED) || compare(a.title, b.title))

// The same as on its own page, so the key there knows that it plays.
const fromPlaylist = ({ _id, title }) => ({ type: 'playlist', id: _id, label: title })

/** The playlists, the liked songs and the own songs of an artist: one list at a time. */
export default function Library() {
  const user = useAuthStore((state) => state.user)
  const isArtist = isArtistApproved(user)
  const { playlists, liked, songs, error, reload, createPlaylist, deletePlaylist } = useLibraryData({ isArtist })
  const files = useLocalSongsStore((state) => state.songs)
  const filesError = useLocalSongsStore((state) => state.error)
  const [params, setParams] = useSearchParams()
  const navigationType = useNavigationType()
  const [text, setText] = useState('')
  const [order, setOrder] = useLocalStorageState('libraryOrder', 'newest')
  const [isNaming, setIsNaming] = useState(false)
  const [chosen, setChosen] = useState(null) // the playlist with the open menu
  const dots = useRef(null)

  const likedRow = liked ? [{ _id: LIKED, title: 'Liked songs', songs: liked }] : []
  const views = [
    // Both come together, so no row moves down. When the likes fail, the playlists are still there.
    { id: 'playlists', name: 'Playlists', list: playlists && (liked || error) ? [...likedRow, ...playlists] : undefined },
    { id: LIKED, name: 'Liked songs', chip: 'Liked', list: liked, type: 'playlist' },
    { id: FILES, name: 'My files', list: files, type: 'files' },
    ...(isArtist ? [{ id: 'songs', name: 'Your songs', chip: 'Uploads', list: songs, type: 'artist' }] : []),
  ]
  const view = views.find(({ id }) => id === params.get('show')) || views[0]
  const isPlaylists = view.id === 'playlists'
  const isFiles = view.id === FILES
  const from = { type: view.type, id: view.id, label: view.name } // the liked songs: the same as on their own page
  const all = view.list

  // The field stays as long as there are words in it, also when the list gets short meanwhile.
  const hasTools = all?.length > MANY || Boolean(text)
  const isByName = hasTools && order === 'name'
  const words = text.trim()
  const shown = all && (isByName ? sortByName(all) : all).filter((item) => hasWords(isPlaylists ? item.title : `${item.title} ${getArtistName(item)}`, words))
  const isNotFound = Boolean(words) && !shown?.length
  // Files that cannot be read right now are still there: "Play your own songs" would sound as if they were lost.
  const isEmpty = !(isPlaylists ? playlists : all)?.length && !(isFiles && filesError)

  // The address keeps the list, so the Back button finds it again.
  const show = (id) => {
    setText('')
    setParams(id === 'playlists' ? {} : { show: id }, { replace: true })
  }

  const openMenu = (event, playlist) => {
    dots.current = event.currentTarget
    setChosen(playlist)
  }

  return (
    <div className="content-shell library">
      <div className="library-top">
        <div className="library-chips" role="group" aria-label="What to show">
          {/* Short words: a phone has room for all four. On a very small one the row moves with the finger. */}
          {views.map(({ id, name, chip = name }) => (
            <button type="button" className="chip" key={id} aria-pressed={id === view.id} onClick={() => show(id)}>{chip}</button>
          ))}
        </div>
        <button type="button" className="key" onClick={() => setIsNaming(true)} aria-label="New playlist" title="New playlist" aria-haspopup="dialog">
          <Icon name="add" size={24} />
        </button>
      </div>

      {error ? (
        <div className="error-banner">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
        </div>
      ) : null}

      {isFiles ? <MyFiles /> : null}

      {!all && (!error || isFiles) ? <LibraryGhost isPlaylists={isPlaylists} /> : null}

      {all ? (
        // A tap on a chip lets the new list come in. On the way back it is simply there.
        <div className={`library-view${navigationType === 'REPLACE' ? ' is-new' : ''}`} key={view.id}>
          {!isPlaylists && all.length ? (
            <SongKeys songs={shown} from={from} count={words ? `${shown.length} of ${countSongs(all.length)}` : countSongs(all.length)}>
              {view.id === 'songs' ? <Link className="chip library-studio" to="/artist">Artist Studio</Link> : null}
              {isFiles ? <AddFiles className="chip library-studio" /> : null}
            </SongKeys>
          ) : null}

          {hasTools ? <LibraryTools text={text} onText={setText} isByName={isByName} onOrder={setOrder} /> : null}

          {isPlaylists ? (
            <ul className="song-list library-lists" aria-label="Playlists">
              {shown.map((playlist) => <PlaylistRow key={playlist._id} playlist={playlist} onMore={(event) => openMenu(event, playlist)} />)}
            </ul>
          ) : (
            <ul className="song-list library-songs" aria-label={view.name}>
              {shown.map((song) => <SongRow key={getTrackId(song)} song={song} songs={shown} from={from}>{isFiles ? (leave) => <FileMenu song={song} leave={leave} /> : null}</SongRow>)}
            </ul>
          )}

          {isNotFound || isEmpty ? <NothingHere view={view.id} words={isNotFound ? words : ''} onNew={() => setIsNaming(true)} /> : null}
        </div>
      ) : null}

      {isNaming ? <NewPlaylist onCreate={createPlaylist} onClose={() => setIsNaming(false)} /> : null}
      {chosen ? <PlaylistMenu playlist={chosen} near={dots} onDelete={deletePlaylist} onClose={() => setChosen(null)} /> : null}
    </div>
  )
}

/** The same places as the list that comes, so nothing jumps when it arrives. */
function LibraryGhost({ isPlaylists }) {
  return (
    <div className="library-view" role="status" aria-label="Loading your library">
      {isPlaylists ? null : <span className="ghost library-ghost-keys" />}
      <div className={isPlaylists ? 'library-lists' : 'library-songs'}>
        {[1, 2, 3, 4, 5, 6].map((row) => <span className="ghost ghost-row" key={row} />)}
      </div>
    </div>
  )
}

/** Why there is nothing, and what to do now. words: what was searched for. */
function NothingHere({ view, words, onNew }) {
  if (words) {
    return (
      <div className="empty">
        <h2>No match for “{words}”</h2>
        <p>{view === 'playlists' ? 'Try a word from the name of the playlist.' : 'Try a word from the title, or the name of the singer.'}</p>
      </div>
    )
  }

  if (view === 'playlists') {
    return (
      <div className="empty">
        <h2>No playlists yet</h2>
        <p>Put the songs for a trip or a wedding into one list.</p>
        <button type="button" className="btn btn-primary" onClick={onNew}>New playlist</button>
      </div>
    )
  }

  if (view === FILES) {
    return (
      <div className="empty">
        <h2>Play your own songs</h2>
        <p>Choose MP3 or M4A files that you own. They go on when the screen is off.</p>
        <AddFiles className="btn btn-primary" />
        {/* Chrome on Android asks this before it opens the files. */}
        <p className="note only-phone">If your phone asks for the microphone, you can say no.</p>
      </div>
    )
  }

  return view === LIKED ? (
    <div className="empty">
      <h2>No liked songs yet</h2>
      <p>Tap the heart of a song, and it waits for you here.</p>
      <Link className="btn btn-primary" to="/search">Find songs</Link>
    </div>
  ) : (
    <div className="empty">
      <h2>No songs of yours yet</h2>
      <p>The songs you upload in the Artist Studio stand here.</p>
      <Link className="btn btn-primary" to="/artist">Open Artist Studio</Link>
    </div>
  )
}

/** A field and an order, for a list that is too long to look through. */
function LibraryTools({ text, onText, isByName, onOrder }) {
  const field = useRef(null)
  const order = isByName ? 'A to Z' : 'Newest first'

  const search = (event) => {
    event.preventDefault()
    field.current.blur() // the keyboard of the phone goes, the list is seen
  }

  const clear = () => {
    onText('')
    field.current.focus()
  }

  return (
    <div className="library-tools">
      <form className="library-find" role="search" onSubmit={search}>
        <Icon name="search" size={20} />
        <input
          ref={field}
          type="search"
          value={text}
          onChange={(event) => onText(event.target.value)}
          placeholder="Search in your library"
          aria-label="Search in your library"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
        />
        {text ? <button type="button" className="key" onClick={clear} aria-label="Clear search"><Icon name="close" size={18} /></button> : null}
      </form>
      <button type="button" className="chip" onClick={() => onOrder(isByName ? 'newest' : 'name')} aria-label={`${order}, change the order`} title="Change the order">{order}</button>
    </div>
  )
}

/** Play all of them, or in any order. */
function SongKeys({ songs, from, count, children }) {
  const { isPlaying, play, shuffle } = usePlayAll(songs, from)
  const name = isPlaying ? 'Pause' : 'Play all'

  return (
    <div className="library-keys">
      <button type="button" className="key key--play" onClick={play} disabled={!songs.length} aria-label={name} title={name}>
        <PlayPause isPlaying={isPlaying} />
      </button>
      <button type="button" className="key" onClick={shuffle} disabled={songs.length < 2} aria-label="Shuffle" title="Shuffle"><Icon name="shuffle" size={24} /></button>
      <span className="note" role="status">{count}</span>
      {children}
    </div>
  )
}

// A playlist without a cover of its own shows the one of its first song. That picture can come from YouTube.
const getCoverSource = ({ _id, coverUrl, songs }) => (_id === LIKED || coverUrl ? null : songs[0]?.source)

function PlaylistCover({ playlist, className }) {
  if (playlist._id === LIKED) return <span className={`artwork liked-cover ${className}`}><Icon name="heart" size={24} /></span>
  return <Artwork item={{ title: playlist.title, coverUrl: playlist.coverUrl || getCoverUrl(playlist.songs[0]) }} size="small" className={className} />
}

/** One playlist in the list. A tap opens it, everything else is behind the three dots. */
function PlaylistRow({ playlist, onMore }) {
  const { _id, title, songs } = playlist

  return (
    <li className="song-row">
      <Link className="song-hit" to={`/playlists/${_id}`} aria-label={`${title}, ${countSongs(songs.length)}`}>
        <PlaylistCover playlist={playlist} className="song-cover library-cover" />
        <SongName title={title} note={countSongs(songs.length)} source={getCoverSource(playlist)} />
      </Link>
      <button type="button" className="key" onClick={onMore} aria-label={`More for ${title}`} aria-haspopup="dialog"><Icon name="more" size={22} /></button>
    </li>
  )
}

/** The three dots of a playlist. Deleting asks first. */
function PlaylistMenu({ playlist, near, onDelete, onClose }) {
  const [isAsking, setIsAsking] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')
  const { _id, title, songs } = playlist
  const { isPlaying, play } = usePlayAll(songs, fromPlaylist(playlist))

  const remove = async (leave) => {
    setIsBusy(true)
    setError('')
    try {
      await onDelete(_id)
      showToast({ message: 'Playlist deleted.', tone: 'success' })
      leave()
    } catch (problem) {
      setError(problem.message)
      setIsBusy(false)
    }
  }

  const question = `Delete “${title}”?`
  const head = isAsking ? <h2 className="collection-question">{question}</h2> : (
    <>
      <PlaylistCover playlist={playlist} className="menu-cover" />
      <div className="menu-song"><h2 dir="auto">{title}</h2><p className="note"><YouTubeSign source={getCoverSource(playlist)} />{countSongs(songs.length)}</p></div>
    </>
  )

  return (
    <Sheet title={isAsking ? question : title} head={head} near={near} onClose={onClose}>
      {(leave) => (isAsking ? (
        <div className="sheet-form sheet-step">
          <p className="note">The songs stay, only this list goes away.</p>
          {error ? <p className="note is-error" role="alert">{error}</p> : null}
          <button type="button" className="btn btn-danger" onClick={() => remove(leave)} disabled={isBusy}>{isBusy ? 'Deleting…' : 'Delete'}</button>
          {/* The lowest place, where a second quick tap on "Delete playlist" lands. */}
          <button type="button" className="btn btn-ghost" onClick={leave} autoFocus>Cancel</button>
        </div>
      ) : (
        <div className="menu">
          {songs.length ? (
            <button type="button" className="menu-item" onClick={() => { play(); leave() }}>
              <Icon name={isPlaying ? 'pause' : 'play'} size={22} /><span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
          ) : null}
          <Link className="menu-item" to={`/playlists/${_id}`}>
            <Icon name="forward" size={22} />
            <span><strong>Open</strong>{_id === LIKED ? null : <small>To rename it or change its cover</small>}</span>
          </Link>
          {_id === LIKED ? null : (
            <button type="button" className="menu-item is-danger" onClick={() => setIsAsking(true)}>
              <Icon name="trash" size={22} /><span>Delete playlist</span>
            </button>
          )}
        </div>
      ))}
    </Sheet>
  )
}

/** A name and, if wanted, a picture. Then the new playlist opens. */
function NewPlaylist({ onCreate, onClose }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [cover, setCover] = useState(null) // { file, url }
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useRef(null)

  // Not autoFocus: that comes before the sheet is open, and then nothing in it can have the focus.
  useEffect(() => { field.current.focus() }, [])

  // The browser keeps the picture of an address in its memory until it is told to let it go.
  useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url) }, [cover])

  const choose = (event) => {
    const [file] = event.target.files
    const isTooBig = file?.size > runtime.maxUploadMb * 1024 * 1024
    setError(isTooBig ? `This picture is larger than ${runtime.maxUploadMb} MB. Choose a smaller one.` : '')
    if (file && !isTooBig) setCover({ file, url: URL.createObjectURL(file) })
  }

  const fail = (message) => {
    setError(message)
    field.current?.focus()
  }

  const create = async (event) => {
    event.preventDefault()
    const title = name.trim()
    if (isBusy) return
    if (title.length < SHORTEST_NAME) {
      fail(`The name needs at least ${SHORTEST_NAME} letters.`)
      return
    }

    setIsBusy(true)
    setError('')
    try {
      const playlist = await onCreate({ title, cover: cover?.file })
      // Closed in the meantime: then the user is busy with something else.
      if (field.current) navigate(`/playlists/${playlist._id}`)
    } catch (problem) {
      setIsBusy(false)
      fail(problem.message)
    }
  }

  return (
    <Sheet title="New playlist" onClose={onClose}>
      <form className="sheet-form" onSubmit={create} noValidate>
        <div className="library-new">
          <label className="library-picture" title="Choose a cover">
            {cover ? <img src={cover.url} alt="" /> : <><Icon name="image" size={22} />Cover</>}
            <input className="visually-hidden" type="file" accept={PICTURES} onChange={choose} aria-label="Cover, if you want one" />
          </label>
          <input
            ref={field}
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name of the playlist"
            aria-label="Name of the playlist"
            maxLength={LONGEST_NAME}
            autoComplete="off"
            enterKeyHint="done"
          />
        </div>
        {error ? <p className="note is-error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn-primary" disabled={isBusy}>{isBusy ? 'Creating…' : 'Create'}</button>
      </form>
    </Sheet>
  )
}
