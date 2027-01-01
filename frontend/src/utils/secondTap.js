// The second tap of a double one. When a song starts, the player opens and the page moves: what is under the finger now
// is another song, a link or the key that stops the music. Nobody has seen it yet, so nobody has meant it.
const TOO_SOON_MS = 500 // the longest double click of Windows
const SAME_PLACE_PX = 40

let changedAt = -Infinity
let last = { x: Infinity, y: Infinity } // no tap yet, and no place is near to it

/** The page changes under the finger in this moment. */
export const expectSecondTap = () => {
  const now = () => { changedAt = performance.now() }
  now()
  // A slow phone shows it much later, and until then people tap again. This is after the next picture.
  requestAnimationFrame(() => setTimeout(now))
}

// A press of Enter is a click too, but without a place, and it is never dropped.
// The time of the finger and not of this call: a slow phone tells of a tap late.
const isSecondTap = ({ clientX: x, clientY: y, detail, timeStamp }) => (
  Boolean(detail) && timeStamp - changedAt < TOO_SOON_MS && Math.hypot(x - last.x, y - last.y) < SAME_PLACE_PX
)

/** Listens before all others. */
export const dropSecondTap = (event) => {
  if (isSecondTap(event)) {
    event.preventDefault()
    event.stopImmediatePropagation()
  } else last = { x: event.clientX, y: event.clientY }
}

/** A slider moves when the mouse is pressed, before there is a click. */
export const holdSlider = (event) => {
  if (isSecondTap(event)) event.preventDefault()
}
