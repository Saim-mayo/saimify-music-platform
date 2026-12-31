/** What this page is, and in small letters how much there is on it. */
export default function AdminPageHeader({ title, meta }) {
  return (
    <header className="admin-head">
      <h1>{title}</h1>
      <span className="note">{meta}</span>
    </header>
  )
}
