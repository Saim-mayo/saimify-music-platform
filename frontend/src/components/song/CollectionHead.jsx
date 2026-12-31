import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Artwork, Icon, PlayPause, YouTubeSign } from '@/components/ui'
import useCoverLight from '@/hooks/useCoverLight'
import { formatDuration } from '@/utils/formatDuration'
import usePlayAll from './usePlayAll'

const PART = 50
const LONG_NAME = 30 // more letters than this get smaller, so more of them are seen

// Only when every song has a length. Many are stored without one, and "0:00" would be wrong.
const lengthOf = (songs) => {
  const seconds = songs.map((song) => Number(song.duration) || 0)
  return songs.length && seconds.every(Boolean) ? formatDuration(seconds.reduce((sum, one) => sum + one, 0)) : ''
}

/**
 * The top of an album or a playlist: the cover, the name, and the keys that play all of it.
 * from: { type, id, label }, the same that its rows get. source: where the cover comes from. children: more keys.
 */
export default function CollectionHead({ from, coverUrl, source, genre, by, songs, count = songs.length, isLiked = false, isSaving = false, children }) {
  useCoverLight(coverUrl, genre)
  const { isPlaying, play, shuffle } = usePlayAll(songs, from)

  // An empty list says so in its own words, "0 songs" beside them would be too much.
  const size = songs.length ? `${count} ${count === 1 ? 'song' : 'songs'}` : ''
  const note = [by && `by ${by}`, size, lengthOf(songs)].filter(Boolean).join(', ')

  return (
    <header className="collection-head">
      {isLiked
        ? <span className="artwork liked-cover collection-cover"><Icon name="heart" size={48} /></span>
        : <Artwork key={coverUrl} item={{ title: from.label, coverUrl }} size="large" className={`collection-cover${isSaving ? ' is-saving' : ''}`} />}
      <div className="collection-text">
        <h1 className={from.label.length > LONG_NAME ? 'is-long' : ''} title={from.label} dir="auto">{from.label}</h1>
        {note ? <p className="note"><YouTubeSign source={source} />{note}</p> : null}
        <div className="collection-keys">
          {songs.length ? (
            <button type="button" className="key key--play" onClick={play} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${from.type}`}><PlayPause isPlaying={isPlaying} /></button>
          ) : null}
          {songs.length > 1 ? (
            <button type="button" className="key" onClick={shuffle} aria-label={`Shuffle ${from.type}`} title="Shuffle"><Icon name="shuffle" size={24} /></button>
          ) : null}
          {children}
        </div>
      </div>
    </header>
  )
}

/** The songs under the head. children: a function that draws one of them. A very long list comes in parts. */
export function CollectionSongs({ songs, children }) {
  const [shown, setShown] = useState(PART)

  return (
    <>
      <ul className="song-list" aria-label="Songs">{songs.slice(0, shown).map(children)}</ul>
      {songs.length > shown ? (
        <button type="button" className="btn btn-ghost collection-more" onClick={() => setShown(shown + PART)}>Show more</button>
      ) : null}
    </>
  )
}

/** What stands there without an album or a playlist: it is on its way, it did not come, or there is none. */
export function CollectionWait({ type, isLiked = false, loading, error, retry }) {
  if (loading) {
    // The same places as the page that comes, so nothing jumps when the songs arrive.
    return (
      <div className={`content-shell collection-ghost collection-ghost--${isLiked ? 'liked' : type}`} role="status" aria-label={`Loading ${type}`}>
        <div className="collection-head">
          <span className="ghost collection-cover" />
          <div className="collection-text"><span className="ghost" /><span className="ghost" /><span className="ghost" /></div>
        </div>
        <div>{[1, 2, 3, 4, 5, 6].map((row) => <span className="ghost ghost-row" key={row} />)}</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="content-shell">
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={retry}>Retry</button>
        </div>
      </div>
    )
  }

  return (
    <div className="content-shell">
      <div className="empty">
        <h1>{type === 'album' ? 'Album not found' : 'Playlist not found'}</h1>
        <p>It was deleted, or it is private.</p>
        {type === 'album'
          ? <Link className="btn btn-primary" to="/home">Go to Home</Link>
          : <Link className="btn btn-primary" to="/library">Go to your library</Link>}
      </div>
    </div>
  )
}
