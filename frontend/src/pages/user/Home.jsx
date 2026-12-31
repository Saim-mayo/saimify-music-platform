import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { DemoNotice } from '@/components/common'
import UpNext from '@/components/player/UpNext'
import { Shelf, SongCard } from '@/components/song'
import { Artwork } from '@/components/ui'
import { getArtistName, getTrackId } from '@/domain/media'
import useHomeData from '@/features/home/useHomeData'
import { usePlayerStore } from '@/store'
import HomeDeck from './HomeDeck'
import HomeKinds from './HomeKinds'
import { groupByGenre, withoutTwins } from './homeShelves'

const DECK = 8
const SHELF = 10

export default function Home() {
  const isStageOpen = usePlayerStore((state) => state.isStageOpen && Boolean(state.currentTrack))
  const { history, albums, trending, popular, isLoading, errors, reload } = useHomeData()

  const deck = useMemo(() => popular.slice(0, DECK), [popular])
  const kinds = useMemo(() => groupByGenre(popular), [popular])
  const recent = useMemo(() => withoutTwins(history).slice(0, SHELF), [history])
  const hot = useMemo(() => trending.slice(0, SHELF), [trending])
  const problem = errors.trending || errors.albums || errors.history

  return (
    <div className="content-shell home">
      <h1 className="visually-hidden">Home</h1>

      {isLoading && !popular.length ? <HomeGhost isShort={isStageOpen} /> : null}
      {/* The song that plays is the big thing now, and its next ones follow. */}
      {isStageOpen ? <UpNext className="home-next" /> : deck.length ? <HomeDeck songs={deck} queue={popular} /> : null}
      {kinds.length ? <HomeKinds kinds={kinds} /> : null}

      {problem ? (
        <div className="error-banner">
          <span>{problem}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
        </div>
      ) : null}

      {recent.length ? (
        <Shelf title="Recently played">{recent.map((song) => <SongCard key={getTrackId(song)} song={song} songs={recent} />)}</Shelf>
      ) : null}
      {hot.length ? (
        <Shelf title="Trending">{hot.map((song) => <SongCard key={getTrackId(song)} song={song} songs={hot} />)}</Shelf>
      ) : null}
      {albums.length ? (
        <Shelf title="Albums">
          {albums.map((album) => (
            <Link className="album-tile" key={album._id} to={`/albums/${encodeURIComponent(album._id)}`}>
              <Artwork item={album} className="album-cover" />
              <strong title={album.title} dir="auto">{album.title || 'Untitled'}</strong>
              <small>{getArtistName(album)}</small>
            </Link>
          ))}
        </Shelf>
      ) : null}

      <DemoNotice />
    </div>
  )
}

/** The same places as the page that comes, so nothing jumps when the songs arrive. */
function HomeGhost({ isShort }) {
  return (
    <div className="home-ghost" role="status" aria-label="Loading songs">
      {isShort ? null : <><span className="ghost ghost-deck" /><span className="ghost ghost-name" /></>}
      {[1, 2, 3].map((row) => <span className="ghost ghost-row" key={row} />)}
    </div>
  )
}
