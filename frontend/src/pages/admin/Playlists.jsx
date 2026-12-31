import { useState } from 'react'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import { ConfirmAction } from '@/components/common'
import { Sheet } from '@/components/ui'
import { useAdminCatalog } from '@/features/admin/useAdminData'

export default function Playlists() {
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState(null)
  const [toDelete, setToDelete] = useState(null)
  const { items: playlists, page, setPage, loading, error, pagination, reload, remove } = useAdminCatalog('playlists', search)

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Playlists" meta={loading ? 'Loading…' : `${pagination.totalItems || 0} playlists`} />

        <div className="admin-filters">
          <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title or owner" aria-label="Search by title or owner" />
          <button type="button" className="btn btn-ghost" onClick={() => { setPage(1); void reload() }}>Search</button>
        </div>

        {error ? <p className="error-banner" role="alert">{error}</p> : null}

        <div className="table-scroll">
          <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Owner</th>
              <th>Song count</th>
              <th>Visibility</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {playlists.map((playlist) => (
              <tr key={playlist._id}>
                <td dir="auto" title={playlist.title}>{playlist.title || 'Untitled'}</td>
                <td>{playlist.user?.username || 'Unknown owner'}</td>
                <td>{playlist.songs?.length || 0}</td>
                <td>{playlist.isPublic ? 'Public' : 'Private'}</td>
                <td>{playlist.createdAt ? new Date(playlist.createdAt).toLocaleDateString() : '—'}</td>
                <td>
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-compact" onClick={() => setChosen(playlist)}>View</button>
                    <button type="button" className="btn btn-danger btn-compact" onClick={() => setToDelete(playlist)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>

        {playlists.length === 0 && !loading ? <p>No playlists found.</p> : null}

        <div className="admin-pagination">
          <button type="button" className="btn btn-ghost btn-compact" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
          <span className="subtitle">Page {pagination.currentPage || page} / {pagination.totalPages || 1}</span>
          <button type="button" className="btn btn-ghost btn-compact" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>

        {chosen ? (
          <Sheet title={chosen.title || 'Untitled'} onClose={() => setChosen(null)}>
            <dl className="admin-facts">
              <dt>Owner</dt><dd>{chosen.user?.username || 'Unknown'}</dd>
              <dt>Visibility</dt><dd>{chosen.isPublic ? 'Public' : 'Private'}</dd>
              <dt>Songs</dt><dd>{chosen.songs?.length || 0}</dd>
            </dl>
          </Sheet>
        ) : null}
        {toDelete ? <ConfirmAction name={toDelete.title || 'Untitled'} note="The songs stay, only this list goes away." onConfirm={() => remove(toDelete._id)} onClose={() => setToDelete(null)} /> : null}
      </div>
    </AdminLayout>
  )
}
