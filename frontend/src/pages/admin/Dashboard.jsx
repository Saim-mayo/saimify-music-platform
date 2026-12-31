import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAdminAuditLog } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

// The server writes "ban_user".
const inWords = (action) => `${action.charAt(0).toUpperCase()}${action.slice(1).replaceAll('_', ' ')}`

export default function Dashboard() {
  const { items: logs, page, setPage, loading, error, pagination } = useAdminAuditLog()
  const actionSummary = useMemo(() => {
    const summary = new Map()
    logs.forEach((log) => summary.set(log.action, (summary.get(log.action) || 0) + 1))
    return [...summary.entries()].sort(([, firstCount], [, secondCount]) => secondCount - firstCount).slice(0, 3)
  }, [logs])

  const quickActions = [
    { label: 'Users', detail: 'Access and subscriptions', to: '/admin/users' },
    { label: 'Artist requests', detail: 'Approve or reject new artists', to: '/admin/artists' },
    { label: 'Songs', detail: 'The latest uploads', to: '/admin/songs' },
    { label: 'Playlists', detail: 'What listeners made', to: '/admin/playlists' },
  ]

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Dashboard" meta={loading ? 'Loading…' : ''} />

        <section className="admin-cards" aria-label="Summary of the actions">
          <article>
            <span>All actions</span>
            <strong>{pagination.totalItems || 0}</strong>
          </article>
          <article>
            <span>On this page</span>
            <strong>{logs.length}</strong>
          </article>
          <article>
            <span>Most often here</span>
            <strong>{actionSummary.length ? inWords(actionSummary[0][0]) : 'Nothing yet'}</strong>
          </article>
        </section>

        <section>
          <h2>Shortcuts</h2>
          <div className="admin-cards">
            {quickActions.map((action) => (
              <Link key={action.to} to={action.to}>
                <strong>{action.label}</strong>
                <span>{action.detail}</span>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2>Last actions</h2>
          {error ? <p className="error-banner" role="alert">{error}</p> : null}
          {logs.length === 0 && !loading ? <p>No admin has changed anything yet.</p> : null}
          {logs.length === 0 ? null : (
            <>
              <ul className="admin-list">
                {logs.map((it) => (
                  <li key={it._id}>
                    <span><strong>{inWords(it.action)}</strong><small>{it.targetUsername || it.targetUserId || 'Unknown target'}</small></span>
                    <time dateTime={it.createdAt}>{new Date(it.createdAt).toLocaleString()}</time>
                  </li>
                ))}
              </ul>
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
            </>
          )}
        </section>
      </div>
    </AdminLayout>
  )
}
