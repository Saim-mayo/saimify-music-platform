/** A heading and a row of cards that moves sideways. The next card always looks in a little. */
export default function Shelf({ title, action = null, children }) {
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="shelf-track">{children}</div>
    </section>
  )
}
