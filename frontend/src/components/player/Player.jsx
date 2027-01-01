import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { getCoverUrl } from '@/domain/media'
import { useAuthStore, usePlayerStore } from '@/store'
import { getMediaElement } from '@/store/mediaElement'
import { startMediaSession } from '@/store/mediaSession'
import { readCover, tonesOfGenre } from '@/utils/coverLight'
import { showLight } from '@/utils/roomLight'
import { youtubeMedia } from '@/store/youtubeMedia'
import { landCover, rememberTap } from '@/utils/motion'
import { dropSecondTap, expectSecondTap, holdSlider } from '@/utils/secondTap'
import MiniWindow from './MiniWindow'
import ResumeBar from './ResumeBar'
import Stage from './Stage'
import { startAwayNote } from './awayNote'

const SIGNS_OF_LIFE = ['waiting', 'playing', 'error']

/**
 * The styles make room for the stage or the bar, also for sheets outside of the player.
 * It stands before the stage in the page: effects run in this order, and the stage measures its room.
 */
function RoomFor({ kind }) {
  useLayoutEffect(() => {
    const { dataset } = document.documentElement
    if (kind) dataset.stage = kind
    else delete dataset.stage
    return () => { delete dataset.stage }
  }, [kind])
  return null
}

/**
 * The player. It is mounted once for all pages, so the music goes on while pages change.
 * A song that was started is on the stage, one that only waits is in the small bar.
 */
export default function Player() {
  const mediaRef = useRef(null)
  const prevTrackIdRef = useRef(null)
  const { pathname } = useLocation()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const track = usePlayerStore((state) => state.currentTrack)
  const isOpen = usePlayerStore((state) => state.isStageOpen && Boolean(state.currentTrack))
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const volume = usePlayerStore((state) => state.volume)
  const muted = usePlayerStore((state) => state.muted)
  const { registerAudioElement, refreshQueue, setProgress, setDuration } = usePlayerStore.getState()

  const trackId = track?._id
  const streamUrl = track?.streamUrl
  const coverUrl = getCoverUrl(track)
  const genre = track?.genre

  // A callback ref, because React calls it exactly when the <audio> element is
  // created or removed. The store plays through this element.
  const setAudioRef = useCallback((element) => {
    mediaRef.current = element ? getMediaElement(element) : null
    registerAudioElement(mediaRef.current)
  }, [registerAudioElement])

  useEffect(() => {
    if (!isAuthenticated) return
    refreshQueue().catch(() => {})
  }, [isAuthenticated, refreshQueue])

  // Only the numbers on the screen: the store stops the old song before it loads the
  // new one. A pause here would stop a video that has already started.
  useEffect(() => {
    if (trackId && trackId !== prevTrackIdRef.current) {
      prevTrackIdRef.current = trackId
      setProgress(0)
      setDuration(0)
    } else if (!trackId) {
      prevTrackIdRef.current = null
      if (mediaRef.current) mediaRef.current.currentTime = 0
    }
  }, [trackId, setDuration, setProgress])

  useEffect(() => {
    const media = mediaRef.current
    if (!media) return
    if (!streamUrl || !isPlaying) {
      media.pause()
      return
    }
    media.play().catch((error) => {
      if (error?.name !== 'AbortError') console.error('[Player] Play error:', error)
    })
  }, [isPlaying, streamUrl])

  useEffect(() => {
    const media = mediaRef.current
    if (!media) return
    media.volume = volume
    media.muted = muted
  }, [volume, muted])

  // The light of the room comes from the cover of the song.
  useEffect(() => {
    if (!trackId) return undefined
    let isOld = false
    readCover(coverUrl).then((tones) => {
      if (!isOld) showLight(tones || tonesOfGenre(genre))
    })
    return () => { isOld = true }
  }, [trackId, coverUrl, genre])

  // Music while nobody looks: the keys on a lock screen, and why a video was silent meanwhile.
  useEffect(() => startMediaSession(), [])
  useEffect(() => startAwayNote(), [])

  // The tapped cover flies to the stage. As soon as the video moves, the flight is over.
  useEffect(() => {
    document.addEventListener('click', dropSecondTap, true) // the first one: what it drops, nobody else hears of
    document.addEventListener('click', rememberTap, true)
    document.addEventListener('mousedown', holdSlider, true)
    SIGNS_OF_LIFE.forEach((sign) => youtubeMedia.addEventListener(sign, landCover))
    return () => {
      document.removeEventListener('click', dropSecondTap, true)
      document.removeEventListener('click', rememberTap, true)
      document.removeEventListener('mousedown', holdSlider, true)
      SIGNS_OF_LIFE.forEach((sign) => youtubeMedia.removeEventListener(sign, landCover))
    }
  }, [])

  // The player page has its own big play button.
  const isWaiting = Boolean(track) && !isOpen && !pathname.startsWith('/player')
  const kind = isOpen ? (track.source === 'youtube' ? 'video' : 'song') : isWaiting ? 'bar' : ''
  // Each kind has another height, so the page moves under the finger.
  useLayoutEffect(expectSecondTap, [kind])

  return (
    <>
      {/* There from the start, also without a song. Otherwise the very first song has
          nothing to play on and stays silent. */}
      <audio ref={setAudioRef} preload="auto" />
      <RoomFor kind={kind} />
      <Stage track={track} isOpen={isOpen} />
      <MiniWindow />
      {isWaiting ? <ResumeBar track={track} /> : null}
    </>
  )
}
