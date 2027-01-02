import { useState } from 'react'
import { usePlayerStore } from '@/store'
import { formatDuration, formatRemainingTime } from '@/utils/formatDuration'
import { guardSlider } from '@/utils/secondTap'

// Seconds for one press. The step of the line is one second, that would be many presses.
const ARROWS = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }

/** Where the song is. It has its own component, because it changes four times a second. */
export default function TimeLine() {
  const progress = usePlayerStore((state) => state.progress)
  const duration = usePlayerStore((state) => state.duration)
  const knownDuration = usePlayerStore((state) => Number(state.currentTrack?.duration) || 0)
  const seekTo = usePlayerStore((state) => state.seekTo)
  const setUserSeeking = usePlayerStore((state) => state.setUserSeeking)
  // The place under the finger. The song only jumps there when the finger lets go.
  const [held, setHeld] = useState(null)

  // For a moment a new song has no length yet, then the one from the database helps.
  const length = Number.isFinite(duration) && duration > 0 ? duration : knownDuration
  const now = Math.min(held ?? progress, length)

  const hold = (event) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setUserSeeking(true)
    setHeld(progress)
  }

  const letGo = (event) => {
    if (held === null) return
    setUserSeeking(false)
    seekTo(Number(event.currentTarget.value))
    setHeld(null)
  }

  // The browser took the finger to scroll the page. The song has nothing to do with it.
  const cancel = () => {
    setUserSeeking(false)
    setHeld(null)
  }

  const change = (event) => {
    const next = Number(event.target.value)
    if (held === null) seekTo(next) // the keys Home, End and Page
    else setHeld(next)
  }

  const jump = (event) => {
    const seconds = ARROWS[event.key]
    // Alt and an arrow is the way back in the browser.
    if (!seconds || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    seekTo(Math.min(Math.max(now + seconds, 0), length))
  }

  return (
    <div className="time-line">
      <span>{formatDuration(now)}</span>
      <input
        ref={guardSlider}
        type="range"
        min="0"
        max={length}
        step="1"
        value={now}
        disabled={length <= 0}
        style={{ '--at': `${length > 0 ? (now / length) * 100 : 0}%` }}
        onPointerDown={hold}
        onChange={change}
        onKeyDown={jump}
        onPointerUp={letGo}
        onPointerCancel={cancel}
        aria-label="Seek"
        aria-valuetext={`${formatDuration(now)} of ${formatDuration(length)}`}
      />
      <span>-{formatRemainingTime(length, now)}</span>
    </div>
  )
}
