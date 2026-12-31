import { useAdminArtists } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import AdminPagination from './components/AdminPagination'

export default function Artists() {
  const list = useAdminArtists()
  const { items: pending, loading, error, pagination, decideArtist } = list

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Artist requests" meta={loading ? 'Loading…' : `${pagination.totalItems || 0} requests`} />
        {error ? <p className="error-banner" role="alert">{error}</p> : null}
        <ul className="admin-list">
          {pending.map((u) => (
            <li key={u._id}>
              <span><strong>{u.username || 'Unknown'}</strong><small>{u.email || 'No email'}</small><small>Status: {u.artistVerification?.status || 'none'}</small></span>
              <div className="row-actions">
                <button type="button" className="btn btn-primary btn-compact" onClick={() => decideArtist(u._id, true)}>Approve</button>
                <button type="button" className="btn btn-danger btn-compact" onClick={() => decideArtist(u._id, false)}>Reject</button>
              </div>
            </li>
          ))}
        </ul>
        {pending.length === 0 && !loading && !error ? <p>No artist waits for an answer.</p> : null}

        <AdminPagination list={list} />
      </div>
    </AdminLayout>
  )
}
