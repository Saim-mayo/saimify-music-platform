import { useState } from 'react'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import { ConfirmAction } from '@/components/common'
import { Sheet } from '@/components/ui'
import { useAdminCatalog } from '@/features/admin/useAdminData'

export default function Songs() {
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState(null)
  const [toDelete, setToDelete] = useState(null)
  const { items: songs, page, setPage, loading, error, pagination, reload, remove } = useAdminCatalog('songs', search)

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Songs" meta={loading ? 'Loading…' : `${pagination.totalItems || 0} songs`} />

        <div className="admin-filters">
          <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title or artist" aria-label="Search by title or artist" />
          <button type="button" className="btn btn-ghost" onClick={() => { setPage(1); void reload() }}>Search</button>
        </div>

        {error ? <p className="error-banner" role="alert">{error}</p> : null}

        <div className="table-scroll">
          <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Artist</th>
              <th>Upload date</th>
              <th>Play count</th>
              <th>Genre</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {songs.map((song) => (
              <tr key={song._id}>
                <td dir="auto" title={song.title}>{song.title || 'Untitled'}</td>
                <td>{song.artist?.username || song.artist?.name || 'Unknown artist'}</td>
                <td>{song.createdAt ? new Date(song.createdAt).toLocaleDateString() : '—'}</td>
                <td>{song.playCount || 0}</td>
                <td>{song.genre || '—'}</td>
                <td>{song.status || 'active'}</td>
                <td>
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-compact" onClick={() => setChosen(song)}>View</button>
                    <button type="button" className="btn btn-danger btn-compact" onClick={() => setToDelete(song)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>

        {songs.length === 0 && !loading ? <p>No songs found.</p> : null}

        <div className="admin-pagination">
          <button type="button" className="btn btn-ghost btn-compact" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
          <span className="subtitle">Page {pagination.currentPage || page} / {pagination.totalPages || 1}</span>
          <button type="button" className="btn btn-ghost btn-compact" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>

        {chosen ? (
          <Sheet title={chosen.title || 'Untitled'} onClose={() => setChosen(null)}>
            <dl className="admin-facts">
              <dt>Artist</dt><dd>{chosen.artist?.username || 'Unknown'}</dd>
              <dt>Status</dt><dd>{chosen.status || 'active'}</dd>
              <dt>Play count</dt><dd>{chosen.playCount || 0}</dd>
            </dl>
          </Sheet>
        ) : null}
        {toDelete ? <ConfirmAction name={toDelete.title || 'Untitled'} note="Nobody can play this song any more." onConfirm={() => remove(toDelete._id)} onClose={() => setToDelete(null)} /> : null}
      </div>
    </AdminLayout>
  )
}
