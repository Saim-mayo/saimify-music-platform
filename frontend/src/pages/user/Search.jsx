import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SongRow } from '@/components/song'
import { Avatar, Icon } from '@/components/ui'
import { runtime } from '@/config/runtime'
import { GENRES } from '@/domain/genres'
import { getTrackId } from '@/domain/media'
import useGenres from '@/features/home/useGenres'
import { useSearchData } from '@/features/user/useSearchData'
import useUserActions from '@/features/user/useUserActions'
import useDebouncedValue from '@/hooks/useDebouncedValue'
import useLocalStorageState from '@/hooks/useLocalStorageState'
import { SEARCH_FOCUS_EVENT, SEARCH_FOCUS_STORAGE_KEY, usePlayerStore } from '@/store'
import { dispatchErrorToast, showToast } from '@/utils/toast'

const genreOf = (words) => GENRES.find(({ name }) => name.toLowerCase() === words.toLowerCase())?.name || ''

export default function Search() {
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') || '')
  const [recent, setRecent] = useLocalStorageState('recentSearches', [])
  const input = useRef(null)
  const genres = useGenres()
  const { getSongsByArtist } = useUserActions()

  const query = useDebouncedValue(text.trim(), runtime.searchDebounceMs)
  // The name of a kind finds all its songs, other words are searched in titles and singers.
  const genre = genreOf(query)
  const { songs, artists, loading, error, retry } = useSearchData(query, genre)

  // The address keeps the words: the Back button and a shared link find them again.
  useEffect(() => {
    setParams(query ? { q: query } : {}, { replace: true })
  }, [query, setParams])

  useEffect(() => {
    const focus = () => {
      window.sessionStorage.removeItem(SEARCH_FOCUS_STORAGE_KEY)
      input.current?.focus({ preventScroll: true })
    }
    window.addEventListener(SEARCH_FOCUS_EVENT, focus)
    if (window.sessionStorage.getItem(SEARCH_FOCUS_STORAGE_KEY)) focus()
    return () => window.removeEventListener(SEARCH_FOCUS_EVENT, focus)
  }, [])

  // Other words have another list, and it begins at its top. The field stays on the screen, also far down in a long list.
  const searchFor = (words) => {
    setText(words)
    if (window.scrollY > 0) window.scrollTo(0, 0)
  }

  // Only words that led to something, not every half word on the way.
  const remember = (words) => {
    if (!words) return
    setRecent((all) => [words, ...all.filter((one) => one.toLowerCase() !== words.toLowerCase())].slice(0, runtime.maxRecentSearches))
  }

  const submit = (event) => {
    event.preventDefault()
    remember(text.trim())
    input.current.blur() // the keyboard of the phone goes, the songs are seen
  }

  const clear = () => {
    searchFor('')
    input.current.focus()
  }

  const playArtist = async (artist) => {
    try {
      const all = (await getSongsByArtist(artist._id))?.songs || []
      if (all.length) usePlayerStore.getState().playTrack(all[0], all, 0)
      else showToast({ message: `${artist.username} has no songs yet.` })
    } catch (requestError) {
      dispatchErrorToast(requestError)
    }
  }

  // Before the delay is over nothing was searched yet.
  const isWaiting = loading || query !== text.trim()
  const isEmpty = !isWaiting && !error && !songs.length && !artists.length

  return (
    <div className="content-shell search">
      <form className="search-field" role="search" onSubmit={submit}>
        <Icon name="search" size={22} />
        <input
          ref={input}
          type="search"
          value={text}
          onChange={(event) => searchFor(event.target.value)}
          placeholder="Songs and artists"
          aria-label="Search songs and artists"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
        />
        {text ? <button type="button" className="key" onClick={clear} aria-label="Clear search"><Icon name="close" size={20} /></button> : null}
      </form>

      {!text.trim() ? (
        <>
          {recent.length ? (
            <section className="recent" aria-label="Recent searches">
              {recent.map((words) => <button type="button" className="chip" key={words} onClick={() => searchFor(words)} title={words}>{words}</button>)}
              <button type="button" className="chip chip--quiet" onClick={() => setRecent([])}>Clear</button>
            </section>
          ) : null}
          <section className="genres" aria-label="Kinds of songs" aria-busy={!genres}>
            {genres ? genres.map(({ name, hue }) => (
              <button type="button" className="genre" key={name} style={{ '--h': hue }} onClick={() => searchFor(name)}>{name}</button>
            )) : GENRES.slice(0, 8).map(({ name }) => <span className="ghost ghost-genre" key={name} />)}
          </section>
        </>
      ) : (
        <div className="results" aria-busy={loading}>
          {error ? (
            <div className="error-banner">
              <span>{error}</span>
              <button type="button" className="btn btn-ghost btn-compact" onClick={retry}>Retry</button>
            </div>
          ) : null}
          {isWaiting && !songs.length && !artists.length ? [1, 2, 3, 4].map((row) => <span className="ghost ghost-row" key={row} />) : null}
          {artists.length ? (
            <section className="artists" aria-label="Artists" onClickCapture={() => remember(query)}>
              {artists.map((artist) => (
                <button type="button" key={artist._id} onClick={() => playArtist(artist)} aria-label={`Play songs by ${artist.username}`}>
                  <Avatar user={artist} />
                  <span>{artist.username}</span>
                </button>
              ))}
              {/* The one that was looked for has room for more than a picture. */}
              {artists.length === 1 && artists[0].bio ? <p className="note" dir="auto">{artists[0].bio}</p> : null}
            </section>
          ) : null}
          {songs.length ? (
            <ul className="song-list" aria-label="Songs" onClickCapture={() => remember(query)}>
              {songs.map((song) => <SongRow key={getTrackId(song)} song={song} songs={songs} />)}
            </ul>
          ) : null}
          {isEmpty ? (
            <div className="empty">
              <h2>No match for “{query}”</h2>
              <p>Try the name of a song or a singer, or a kind like Punjabi.</p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
