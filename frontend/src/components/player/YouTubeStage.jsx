import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { usePlayerStore } from '@/store'
import { youtubeMedia } from '@/store/youtubeMedia'

const GAP = 8

const onSrcChange = (changed) => {
  youtubeMedia.addEventListener('srcchange', changed)
  return () => youtubeMedia.removeEventListener('srcchange', changed)
}

// The video of a YouTube song. It is mounted once and stays while pages change:
// a frame that is moved or built again loads the video again. YouTube wants it
// visible with nothing over it, so it sits above whatever is at the bottom.
export default function YouTubeStage() {
  // Open only when the video was given to the player. A song that is back from
  // the saved queue has no video yet, and an empty black box would cover the page.
  const videoUrl = useSyncExternalStore(onSrcChange, () => youtubeMedia.src)
  const trackUrl = usePlayerStore((state) => state.currentTrack?.streamUrl)
  const isOpen = Boolean(videoUrl) && videoUrl === trackUrl
  const closeVideo = usePlayerStore((state) => state.closeVideo)
  const { pathname } = useLocation()
  const [bottom, setBottom] = useState(GAP)

  const setHost = useCallback((element) => youtubeMedia.setHost(element), [])

  useEffect(() => {
    if (!isOpen) return undefined

    const findBar = () => document.querySelector('.player-bar') || document.querySelector('.bottom-nav')
    // The height of the player bar differs: by screen width, and with an open queue.
    const measure = () => {
      const bar = findBar()
      const top = bar?.getBoundingClientRect().height ? bar.getBoundingClientRect().top : window.innerHeight
      setBottom(Math.round(window.innerHeight - top) + GAP)
    }

    measure()
    const bar = findBar()
    const observer = bar && window.ResizeObserver ? new ResizeObserver(measure) : null
    observer?.observe(bar)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [isOpen, pathname])

  return (
    <aside className={`youtube-stage${isOpen ? ' is-open' : ''}`} style={{ bottom }} aria-label="YouTube video">
      <div className="youtube-stage-video" ref={setHost} />
      {/* Under the video, never on it. */}
      <div className="youtube-stage-note">
        <span>
          Video from YouTube · <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube terms</a> · <a href="/privacy.html">Privacy</a>
        </span>
        <button type="button" className="youtube-stage-close" onClick={closeVideo} aria-label="Close video">✕ Close</button>
      </div>
    </aside>
  )
}
