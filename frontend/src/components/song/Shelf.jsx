import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'
import { isCalm } from '@/utils/motion'

// Where a row stands that is longer than its place. '' for one that is seen as a whole.
const placeOf = ({ scrollLeft, clientWidth, scrollWidth }) => {
  const hidden = scrollWidth - clientWidth
  if (hidden < 2) return ''
  return scrollLeft < 2 ? 'start' : scrollLeft > hidden - 2 ? 'end' : 'middle'
}

/** A heading and a row of cards that moves sideways. The next card always looks in a little. note: one line about them. */
export default function Shelf({ title, icon, action = null, note, children }) {
  const track = useRef(null)
  const [place, setPlace] = useState('')

  useEffect(() => {
    if (!window.ResizeObserver) return undefined
    const observer = new ResizeObserver(([{ target }]) => setPlace(placeOf(target)))
    observer.observe(track.current)
    return () => observer.disconnect()
  }, [children])

  const turn = (way) => track.current.scrollBy({ left: way * track.current.clientWidth * 0.8, behavior: isCalm() ? 'auto' : 'smooth' })

  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{icon ? <Icon name={icon} size={20} /> : null}{title}</h2>
        {action}
        {/* Only for a mouse, which cannot push the row. A finger can, and the Tab key goes from card to card. */}
        {place ? (
          <span className="shelf-keys">
            <button type="button" className="key" tabIndex={-1} onClick={() => turn(-1)} disabled={place === 'start'} aria-label={`${title}: back`}><Icon name="back" size={22} /></button>
            <button type="button" className="key" tabIndex={-1} onClick={() => turn(1)} disabled={place === 'end'} aria-label={`${title}: more`}><Icon name="forward" size={22} /></button>
          </span>
        ) : null}
      </div>
      {note ? <p className="note">{note}</p> : null}
      <div className="shelf-track" ref={track} onScroll={() => setPlace(placeOf(track.current))}>{children}</div>
    </section>
  )
}
