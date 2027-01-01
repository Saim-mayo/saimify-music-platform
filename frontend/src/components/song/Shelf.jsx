import { Icon } from '@/components/ui'

/** A heading and a row of cards that moves sideways. The next card always looks in a little. note: one line about them. */
export default function Shelf({ title, icon, action = null, note, children }) {
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{icon ? <Icon name={icon} size={20} /> : null}{title}</h2>
        {action}
      </div>
      {note ? <p className="note">{note}</p> : null}
      <div className="shelf-track">{children}</div>
    </section>
  )
}
