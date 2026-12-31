import { Link } from 'react-router-dom'

export default function AdminNavbar() {
  return (
    <header className="admin-bar">
      <Link to="/admin/dashboard"><strong>Admin panel</strong></Link>
      <Link to="/">Back to the app</Link>
    </header>
  )
}
