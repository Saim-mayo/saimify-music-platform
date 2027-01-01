import { useEffect, useRef, useState } from 'react'
import { LikeButton } from '@/components/song'
import { BigCover, Icon, PlayPause, YouTubeSign } from '@/components/ui'
import { getArtistName, getCoverUrl, getTrackId } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { readCover, tonesOfGenre } from '@/utils/coverLight'
import { isCalm } from '@/utils/motion'
import { mixLight, showLight } from '@/utils/roomLight'

const sizeOf = (title) => (title.length <= 14 ? 'large' : title.length <= 30 ? 'medium' : 'small')

// Which cover is in the middle. Between two of them it is a number like 2.3.
const placeOf = ({ children, scrollLeft }) => {
  const step = children.length > 1 ? children[1].offsetLeft - children[0].offsetLeft : 0
  return step ? Math.min(Math.max(scrollLeft / step, 0), children.length - 1) : 0
}

/**
 * The first thing on Home: big covers, one beside the other. The light of the room follows the
 * finger from cover to cover. A tap on any of them plays it.
 * queue: the longer list that starts with these songs, so the music goes on after the last cover.
 */
export default function HomeDeck({ songs, queue }) {
  const track = useRef(null)
  const tones = useRef([])
  const [at, setAt] = useState(0)
  const { playTrack } = usePlayerStore.getState()
  const song = songs[at] || songs[0]
  const artist = getArtistName(song)

  useEffect(() => {
    let isOld = false
    Promise.all(songs.map((item) => readCover(getCoverUrl(item)))).then((all) => {
      if (isOld || !track.current) return // Home was left in the meantime
      tones.current = all.map((found, i) => found || tonesOfGenre(songs[i].genre))
      showLight(tones.current[Math.round(placeOf(track.current))])
    })
    return () => { isOld = true }
  }, [songs])

  const follow = () => {
    const place = placeOf(track.current)
    setAt(Math.round(place))
    if (tones.current.length) mixLight(tones.current, place)
  }

  const turn = (way) => track.current.scrollBy({ left: way * track.current.children[0].offsetWidth, behavior: isCalm() ? 'auto' : 'smooth' })

  return (
    <section className="deck" aria-label="Popular songs">
      <div className="deck-track" ref={track} onScroll={follow}>
        {songs.map((item, i) => (
          <button type="button" key={getTrackId(item)} onClick={() => playTrack(item, queue, i)} aria-label={`Play ${item.title} by ${getArtistName(item)}`}>
            <BigCover item={item} className="song-cover" />
            <YouTubeSign source={item.source} />
          </button>
        ))}
      </div>

      <div className="deck-name">
        <div className="stage-name" key={getTrackId(song)} data-size={sizeOf(song.title)}>
          <strong title={song.title} dir="auto">{song.title}</strong>
          <span>{artist}</span>
        </div>
        <LikeButton key={`like-${getTrackId(song)}`} song={song} />
        <button type="button" className="key key--play" onClick={() => playTrack(song, queue, at)} aria-label={`Play ${song.title}`}><PlayPause /></button>
        <button type="button" className="key deck-turn wide-only" onClick={() => turn(-1)} disabled={at === 0} aria-label="Previous cover"><Icon name="back" size={26} /></button>
        <button type="button" className="key deck-turn wide-only" onClick={() => turn(1)} disabled={at === songs.length - 1} aria-label="Next cover"><Icon name="forward" size={26} /></button>
      </div>
    </section>
  )
}
