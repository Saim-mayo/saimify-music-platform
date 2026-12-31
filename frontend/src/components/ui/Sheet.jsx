import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import Icon from './Icon'

const TAP_PX = 8 // a finger that moves less only taps
const FAR = 0.4 // part of the height
const FAST = 0.4 // px per millisecond
const GAP = 16

const isWide = () => Boolean(window.matchMedia?.('(min-width: 1025px)').matches)

// On a laptop a menu opens at its button, on the side where there is room.
const placeAt = (button, panel) => {
  const from = button.getBoundingClientRect()
  const area = panel.parentElement.getBoundingClientRect()
  const isLow = from.top > area.height * 0.55
  const left = Math.min(from.right - panel.offsetWidth, area.width - panel.offsetWidth - GAP)
  const [side, start] = isLow ? ['bottom', area.height - from.top] : ['top', from.bottom]
  Object.assign(panel.style, {
    position: 'absolute',
    left: `${Math.max(GAP, left)}px`,
    [side]: `${start + 4}px`,
    maxHeight: `${area.height - start - 4 - GAP}px`,
    transformOrigin: isLow ? '100% 100%' : '100% 0',
  })
}

const Content = ({ children, leave }) => (typeof children === 'function' ? children(leave) : children)

/**
 * A pane of frosted glass. On a phone it comes from below and can be pulled down again, on a laptop
 * it is a small window, or a menu at the button `near`.
 * It is the <dialog> of the browser: the page behind is out of reach, Escape and the Back button of
 * Android close it, and the focus goes back to where it was.
 * It starts under the video, so it never lies over it (rule of YouTube).
 *
 * children may be a function: it gets `leave`, which closes the sheet.
 * isUnasked: it opens by itself. Then the focus goes to its title, a ring around the cross would
 * look like an answer that is chosen already.
 */
export default function Sheet({ title, head, near, isUnasked = false, onClose, children }) {
  const dialog = useRef(null)
  const panel = useRef(null)
  const heading = useRef(null)
  const body = useRef(null)
  const drag = useRef(null)
  const { pathname, search } = useLocation()
  const page = pathname + search
  const openedOn = useRef(page)

  // First it goes away, then it is taken out of the page.
  const leave = () => {
    // Gone already: a late answer of the server can still ask for it.
    if (!dialog.current || dialog.current.classList.contains('is-leaving')) return
    dialog.current.classList.add('is-leaving')
    const moves = panel.current.getAnimations?.() ?? []
    Promise.allSettled(moves.map((move) => move.finished)).then(onClose)
  }

  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    if (isUnasked) heading.current?.focus()
    if (near?.current && isWide()) placeAt(near.current, panel.current)
    // Only close() gives the focus back to the button, taking the dialog out of the page does not.
    return () => node.close()
  }, [near, isUnasked])

  // Another page: the sheet belongs to the old one.
  useEffect(() => {
    if (page !== openedOn.current) leave()
  })

  // What does not scroll can be pulled anywhere, the rest only at its head.
  useEffect(() => {
    if (!window.ResizeObserver) return undefined
    const measure = () => panel.current?.classList.toggle('is-short', body.current.scrollHeight <= body.current.clientHeight)
    const observer = new ResizeObserver(measure)
    observer.observe(body.current)
    observer.observe(body.current.firstElementChild)
    return () => observer.disconnect()
  }, [])

  const hold = (event) => {
    if (event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('input, textarea, select')) return
    if (!event.target.closest('.sheet-head') && !panel.current.classList.contains('is-short')) return
    drag.current = { from: event.clientY, y: event.clientY, time: event.timeStamp, speed: 0, isPulling: false }
  }

  const pull = (event) => {
    const held = drag.current
    if (!held) return
    if (!held.isPulling) {
      if (Math.abs(event.clientY - held.from) < TAP_PX) return
      held.isPulling = true
      // From here on the finger belongs to the sheet and not to the button under it.
      panel.current.setPointerCapture(event.pointerId)
      panel.current.classList.add('is-held')
    }
    held.speed = (event.clientY - held.y) / Math.max(1, event.timeStamp - held.time)
    held.y = event.clientY
    held.time = event.timeStamp
    panel.current.style.translate = `0 ${Math.max(0, held.y - held.from)}px`
  }

  const letGo = (event) => {
    const held = drag.current
    drag.current = null
    if (!held?.isPulling) return
    const way = held.y - held.from
    const isFast = held.speed > FAST && event.timeStamp - held.time < 100
    const isGoing = event.type === 'pointerup' && way > 0 && (isFast || way > panel.current.offsetHeight * FAR)
    panel.current.classList.remove('is-held')
    panel.current.style.translate = ''
    if (isGoing) leave()
  }

  // React brings the events of a sheet above this one here too, and "cancel" of a file chooser inside.
  const cancel = (event) => {
    if (event.target !== dialog.current) return
    event.preventDefault()
    leave()
  }

  const closed = (event) => {
    if (event.target === dialog.current && !dialog.current.open) onClose()
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={title}
      onCancel={cancel}
      onClose={closed}
      onClick={(event) => { if (event.target === dialog.current) leave() }}
    >
      <div className="sheet-panel" ref={panel} onPointerDown={hold} onPointerMove={pull} onPointerUp={letGo} onPointerCancel={letGo}>
        <header className="sheet-head">
          {head || <h2 ref={heading} tabIndex={isUnasked ? -1 : undefined}>{title}</h2>}
          <button type="button" className="key" onClick={leave} aria-label="Close"><Icon name="close" size={22} /></button>
        </header>
        <div className="sheet-body" ref={body}>
          <div><Content leave={leave}>{children}</Content></div>
        </div>
      </div>
      {/* The page is out of reach now, so messages come in here. See common/Toast.jsx. */}
      <div className="toast-place" role="status" aria-live="polite" />
    </dialog>,
    document.body,
  )
}
