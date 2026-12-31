import { useAdminArtists } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

export default function Artists() {
  const { items: pending, page, setPage, loading, error, pagination, decideArtist } = useAdminArtists()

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
        {!loading && pending.length === 0 ? <p>No artist waits for an answer.</p> : null}

        <div className="admin-pagination">
          <button
            type="button"
            className="btn btn-ghost btn-compact"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >Previous</button>
          <span className="subtitle">Page {pagination.currentPage || page} / {pagination.totalPages || 1}</span>
          <button
            type="button"
            className="btn btn-ghost btn-compact"
            disabled={page >= (pagination.totalPages || 1)}
            onClick={() => setPage((current) => current + 1)}
          >Next</button>
        </div>
      </div>
    </AdminLayout>
  )
}
