import { useMemo } from 'react'
import { DemoNotice } from '@/components/common'
import UpNext from '@/components/player/UpNext'
import { Shelf, SongCard } from '@/components/song'
import { getTrackId } from '@/domain/media'
import useHomeData from '@/features/home/useHomeData'
import { usePlayerStore } from '@/store'
import HomeDeck from './HomeDeck'
import HomeKinds from './HomeKinds'
import { groupByGenre, mostPlayed, pickOfTheDay, withOwnSongs, withoutTwins } from './homeShelves'

const DECK = 8
const DECK_KINDS = 6 // what most people look for stands at the top
const SHELF = 10

export default function Home() {
  const isStageOpen = usePlayerStore((state) => state.isStageOpen && Boolean(state.currentTrack))
  const { popular, history, own, albums, isLoading, errors, reload } = useHomeData()

  const byGenre = useMemo(() => groupByGenre(popular), [popular])
  const kinds = useMemo(() => withOwnSongs(byGenre, own, albums), [byGenre, own, albums])
  const deck = useMemo(() => pickOfTheDay(byGenre.slice(0, DECK_KINDS), DECK), [byGenre])
  const queue = useMemo(() => [...deck, ...popular.filter((song) => !deck.includes(song))], [deck, popular])
  const recent = useMemo(() => withoutTwins(history).slice(0, SHELF), [history])
  const hot = useMemo(() => mostPlayed(popular).slice(0, SHELF), [popular])
  const problem = errors.popular || errors.history
  const isEmpty = !isLoading && !problem && !isStageOpen && !deck.length && !kinds.length && !recent.length

  return (
    <div className="content-shell home">
      <h1 className="visually-hidden">Home</h1>

      {isLoading && !popular.length ? <HomeGhost isShort={isStageOpen} /> : null}
      {/* The song that plays is the big thing now, and its next ones follow. */}
      {isStageOpen ? <UpNext className="home-next" /> : deck.length ? <HomeDeck songs={deck} queue={queue} /> : null}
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
        <Shelf title="Most played">{hot.map((song) => <SongCard key={getTrackId(song)} song={song} songs={hot} />)}</Shelf>
      ) : null}

      {isEmpty ? <div className="empty"><h2>No songs yet</h2><p>New songs show up here.</p></div> : null}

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
