// Movements that need a measure of the page. Everything else is a transition in the styles.
export const DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'

/** The visitor asked for less motion. */
export const isCalm = () => !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches

const FLIGHT_MS = 460
const TAP_IS_OLD_MS = 1000

let tap = null
let flight = null

// The picture inside its box: a wide cover stands with free space in a square one.
const measurePicture = (image) => {
  const box = image.getBoundingClientRect()
  const ratio = image.naturalWidth / image.naturalHeight
  if (window.getComputedStyle(image).objectFit !== 'contain' || !(ratio > box.width / box.height)) return box
  const height = box.width / ratio
  return new DOMRect(box.x, box.y + (box.height - height) / 2, box.width, height)
}

/**
 * Listens to every click before the page does: it remembers which cover was tapped and where.
 * So no page has to know that covers fly.
 */
export const rememberTap = ({ target }) => {
  const image = target.closest?.('button, a')?.querySelector('img') || target.closest?.('article, li')?.querySelector('img')
  tap = image ? { url: image.src, picture: image.currentSrc || image.src, box: measurePicture(image), time: performance.now() } : null
}

/**
 * A copy of the tapped cover flies into the player. Only when it is the cover of the new song.
 * place: where it lands. hidden: what waits there until the copy has arrived.
 */
export const flyCover = (coverUrl, place, hidden) => {
  const from = tap
  tap = null
  if (!from || !coverUrl || !place?.animate || isCalm()) return
  if (from.url !== new URL(coverUrl, window.location.href).href || performance.now() - from.time > TAP_IS_OLD_MS) return

  const to = place.getBoundingClientRect()
  if (!to.width || !to.height || !from.box.width) return

  const copy = new Image()
  copy.src = from.picture // the sharp one, if it is there
  copy.alt = ''
  copy.decoding = 'sync'
  copy.className = 'flight'
  Object.assign(copy.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` })
  document.body.append(copy)

  const timing = { duration: FLIGHT_MS, easing: DRAWER }
  const start = `translate(${from.box.left - to.left}px, ${from.box.top - to.top}px) scale(${from.box.width / to.width}, ${from.box.height / to.height})`
  hidden?.animate([{ opacity: 0 }, { opacity: 0 }], timing)
  flight = copy.animate([{ transform: start }, { transform: 'none' }], timing)
  flight.finished.finally(() => copy.remove())
}

/** Ends the flight at once: the video is there, and nothing may lie over it. */
export const landCover = () => {
  if (flight?.playState === 'running') flight.finish()
}

/** The page slides to its place from `way` px above (or below) it. */
export const slidePage = (way) => {
  if (isCalm()) return
  document.querySelectorAll('.topbar, .main-layout').forEach((part) => {
    part.animate?.([{ transform: `translateY(${way}px)` }, { transform: 'none' }], { duration: way < 0 ? FLIGHT_MS : 320, easing: DRAWER })
  })
}
