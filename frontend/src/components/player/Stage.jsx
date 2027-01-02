import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LikeButton } from '@/components/song'
import { Artwork, BigCover, Icon, PlayPause } from '@/components/ui'
import { getArtistName, getCoverUrl } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { youtubeMedia } from '@/store/youtubeMedia'
import { flyCover, isTapGone, readShift, slidePage } from '@/utils/motion'
import PlayerKeys from './PlayerKeys'
import QueueSheet from './QueueSheet'
import TimeLine from './TimeLine'
import UpNext from './UpNext'

const onSrcChange = (changed) => {
  youtubeMedia.addEventListener('srcchange', changed)
  return () => youtubeMedia.removeEventListener('srcchange', changed)
}

// YouTube titles stay as they are. A long one gets smaller letters and a second line.
const sizeOf = (title) => (title.length <= 16 ? 'large' : title.length <= 34 ? 'medium' : 'small')

// How much of the page the stage takes from above. On a laptop it stands beside the page.
const measureHeight = (stage) => {
  const { display } = window.getComputedStyle(stage)
  if (display === 'contents') return [...stage.children].reduce((sum, part) => sum + part.offsetHeight, 0)
  return display === 'grid' ? stage.offsetHeight : 0
}

/**
 * Where the song plays. On a phone at the top of the screen, on a laptop in the right column.
 * It is on top because menus, sheets and messages come from below: so nothing meets the video.
 * The box of the video is always in the page. A frame that is moved or built again loads again.
 */
export default function Stage({ track, isOpen }) {
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const { togglePlay, skipNext, closeVideo } = usePlayerStore.getState()
  const videoUrl = useSyncExternalStore(onSrcChange, () => youtubeMedia.src)
  const { pathname } = useLocation()
  const stage = useRef(null)
  const height = useRef(0)
  const wasOpen = useRef(false)
  const hadVideo = useRef(false)
  // Read before the change is on the page: a browser moves a page itself when it gets shorter than its place.
  const placeBefore = window.scrollY
  // How far the page has moved under the title: 0 not at all, 1 a little, 2 the keys are gone.
  const [depth, setDepth] = useState(0)
  const [isQueueOpen, setIsQueueOpen] = useState(false)

  const isVideo = track?.source === 'youtube'
  const isVideoOpen = isOpen && isVideo && videoUrl === track.streamUrl
  const coverUrl = getCoverUrl(track)
  const trackId = track?._id

  const setHost = useCallback((element) => youtubeMedia.setHost(element), [])

  // The page makes room. When it is scrolled, the tapped song keeps its place, so nothing jumps under the finger. The
  // height of the player is not enough for that: Home puts away its big covers in the same moment.
  const makeRoom = useEffectEvent(() => {
    const now = isOpen ? measureHeight(stage.current) : 0
    const more = now - height.current
    const isOpening = isOpen && !wasOpen.current
    height.current = now
    wasOpen.current = isOpen

    const shift = readShift()
    // A tapped big cover is the player now, and that stands at the top.
    const isTop = !placeBefore || (isOpening && isTapGone())
    if (isTop) {
      if (placeBefore) window.scrollTo(0, 0)
      if (more) slidePage(-(shift ?? more))
      // A laptop: the player stands beside the list, which gets narrower and longer.
      else if (isOpening && shift) window.scrollBy(0, shift)
    } else if (shift) window.scrollBy(0, shift)
    else if (shift === null && more) window.scrollTo(0, placeBefore + more)
  })
  useLayoutEffect(() => makeRoom(), [isOpen, isVideo])

  useLayoutEffect(() => {
    const isBusy = isVideo && hadVideo.current
    hadVideo.current = isOpen && isVideo
    // Not over a video that is there already: nothing may lie on it (rule of YouTube).
    if (!isOpen || isBusy) return
    // Of the three possible places only one is visible.
    const places = [...stage.current.querySelectorAll('.stage-video, .stage-art, .stage-thumb')]
    const place = places.find((element) => element.getBoundingClientRect().width > 0)
    flyCover(coverUrl, place, isVideo ? place?.querySelector('.stage-stand-in') : place)
  }, [isOpen, trackId, coverUrl, isVideo])

  // On a phone the title stays and the keys scroll away under it. The title turns to glass first,
  // then play and next move up to it.
  useEffect(() => {
    if (!isOpen || !window.IntersectionObserver) return undefined
    const title = stage.current.querySelector('.stage-title')
    const more = stage.current.querySelector('.stage-more')
    let observer = null

    const observe = () => {
      observer?.disconnect()
      height.current = measureHeight(stage.current) // on its side, a phone has another player
      setDepth(0)
      if (window.getComputedStyle(title).position !== 'sticky') return
      const covered = Math.round(title.getBoundingClientRect().bottom)
      observer = new IntersectionObserver(
        ([entry]) => setDepth(entry.intersectionRatio < 0.45 ? 2 : entry.intersectionRatio < 0.99 ? 1 : 0),
        { rootMargin: `-${covered}px 0px 0px 0px`, threshold: [0, 0.45, 0.99] },
      )
      observer.observe(more)
    }

    observe()
    window.addEventListener('resize', observe)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', observe)
    }
  }, [isOpen, isVideo])

  // A laptop has room for the player page, on a phone the same comes in a sheet.
  const openQueue = (event) => {
    if (window.matchMedia?.('(min-width: 1025px)').matches) return
    event.preventDefault()
    setIsQueueOpen(true)
  }
  const toPlayer = { to: '/player', state: { from: pathname }, onClick: openQueue }

  return (
    <section className={`stage${isOpen ? ' is-open' : ''}`} aria-label="Player" ref={stage}>
      <div className="stage-back" />

      <div className={`stage-video${isVideoOpen ? ' is-open' : ''}`} role="group" aria-label="YouTube video">
        {/* Behind the frame: it is seen until YouTube draws there, and never lies over the video. */}
        {isVideoOpen && coverUrl ? <BigCover item={track} className="stage-stand-in" /> : null}
        <div className="stage-frame" ref={setHost} />
      </div>

      {isOpen ? (
        <>
          {isVideo ? null : <Artwork key={`art-${trackId}`} item={track} size="large" className="stage-art" />}

          <div className={`stage-title${depth ? ' is-over' : ''}`}>
            {isVideo ? null : <Artwork key={trackId} item={track} size="small" className="stage-thumb" />}
            <Link className="stage-name" {...toPlayer} key={`name-${trackId}`} data-size={sizeOf(track.title)}>
              <strong title={track.title} dir="auto">{track.title}</strong>
              <span>{getArtistName(track)}</span>
            </Link>
            {depth === 2 ? (
              <span className="stage-side" key="keys">
                <button type="button" className="key" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}><PlayPause isPlaying={isPlaying} /></button>
                <button type="button" className="key key--solid" onClick={skipNext} aria-label="Next song"><Icon name="next" size={24} /></button>
              </span>
            ) : (
              <span className="stage-side" key="extras">
                <LikeButton key={trackId} song={track} />
                <Link className="key" {...toPlayer} aria-label="Queue and more" title="Queue and more"><Icon name="queue" size={24} /></Link>
              </span>
            )}
          </div>

          <div className="stage-more">
            <TimeLine />
            <PlayerKeys />
            {isVideo ? (
              // Under the video, never on it. The two links are a rule of YouTube.
              <div className="stage-source">
                <a className="youtube-sign youtube-sign--large" href={`https://www.youtube.com/watch?v=${track.youtubeId}`} target="_blank" rel="noopener" aria-label="This video on YouTube" title="This video on YouTube" />
                <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube terms</a>
                <a href="/privacy.html">Privacy</a>
                <button type="button" onClick={closeVideo} aria-label="Close video"><Icon name="close" size={16} /> Close</button>
              </div>
            ) : null}
          </div>

          <UpNext className="stage-next" />
        </>
      ) : null}
      {isOpen && isQueueOpen ? <QueueSheet track={track} onClose={() => setIsQueueOpen(false)} /> : null}
    </section>
  )
}
