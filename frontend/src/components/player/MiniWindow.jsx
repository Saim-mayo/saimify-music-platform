import { useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { SongName } from '@/components/song'
import { Artwork, Icon, PlayPause } from '@/components/ui'
import { getArtistName } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { useMiniWindowStore } from '@/store/miniWindowStore'
import TimeLine from './TimeLine'

// What stands on the <html> of the page: its language, its theme and the colour of the song (utils/roomLight.js).
const LOOK = ['lang', 'data-theme', 'style']

/**
 * The player in the small window above all other windows. It is only a remote control: the sound comes from
 * the page. The window is an empty page of its own, and React puts this part of ours into it.
 */
export default function MiniWindow() {
  const target = useMiniWindowStore((state) => state.target)
  const track = usePlayerStore((state) => state.currentTrack)

  // Without the player there is no sound, and nothing to control.
  useEffect(() => () => useMiniWindowStore.getState().close(), [])

  return target && track ? createPortal(<MiniPlayer target={target} track={track} />, target.document.body) : null
}

function MiniPlayer({ target, track }) {
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const { togglePlay, skipPrevious, skipNext } = usePlayerStore.getState()
  const artist = getArtistName(track)

  // The theme and the light change while the window is open. This runs before anything is seen in it.
  useLayoutEffect(() => {
    const from = document.documentElement
    const to = target.document.documentElement
    const copy = () => LOOK.forEach((name) => to.setAttribute(name, from.getAttribute(name) ?? ''))
    copy()
    const observer = new MutationObserver(copy)
    observer.observe(from, { attributeFilter: LOOK })
    return () => observer.disconnect()
  }, [target])

  // Space plays and pauses from everywhere. On a key it stays the press of that key.
  useEffect(() => {
    const press = (event) => {
      if (event.key !== ' ' || event.target.closest('button')) return
      event.preventDefault()
      if (!event.repeat) togglePlay()
    }
    target.addEventListener('keydown', press)
    return () => target.removeEventListener('keydown', press)
  }, [target, togglePlay])

  const key = (label, sign, onClick, className) => (
    <button type="button" className={`key ${className}`} onClick={onClick} aria-label={label} title={label}>{sign}</button>
  )

  return (
    <main className="mini">
      <title>{`${track.title} - ${artist}`}</title>
      <Artwork key={track._id} item={track} size="large" className="mini-cover" />
      <SongName title={track.title} note={artist} />
      {/* The mouse leaves the focus where it is. Else Space would press the key that was clicked last. */}
      <div className="mini-keys" onMouseDown={(event) => event.preventDefault()}>
        {key('Previous track', <Icon name="previous" size={24} />, skipPrevious, 'key--solid')}
        {key(isPlaying ? 'Pause track' : 'Play track', <PlayPause isPlaying={isPlaying} />, togglePlay, 'key--play')}
        {key('Next track', <Icon name="next" size={24} />, skipNext, 'key--solid')}
      </div>
      <TimeLine />
    </main>
  )
}
