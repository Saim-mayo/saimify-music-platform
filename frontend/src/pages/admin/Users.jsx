import { useState } from 'react'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import AdminPagination from './components/AdminPagination'
import { useAdminUsers } from '@/features/admin/useAdminData'

export default function Users() {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const list = useAdminUsers({ search, role, status })
  const { items: users, loading, error, pagination, toggleBan, cancelSubscription } = list

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Users" meta={loading ? 'Loading…' : `${pagination.totalItems || 0} accounts`} />
        <div className="admin-filters">
          <div className="admin-search">
            <input className="input" placeholder="Search by email or username" aria-label="Search by email or username" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button type="button" className="btn btn-ghost" onClick={list.reload}>Search</button>
          </div>
          <select className="input" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All roles</option>
            <option value="user">User</option>
            <option value="artist">Artist</option>
            <option value="admin">Admin</option>
          </select>
          <select className="input" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="false">Active</option>
            <option value="true">Banned</option>
          </select>
        </div>
        {error ? <p className="error-banner" role="alert">{error}</p> : null}
        <div className="table-scroll">
          <table className="table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Email</th>
              <th>Role</th>
              <th>Subscription</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id}>
                <td title={u.username}>{u.username || '—'}</td>
                <td title={u.email}>{u.email || '—'}</td>
                <td>{u.role || 'user'}</td>
                <td>{u.subscription?.plan || 'free'} / {u.subscription?.status || 'free'}</td>
                <td>{u.isBanned ? 'Banned' : 'Active'}</td>
                <td>
                  <div className="row-actions">
                    <button type="button" className={`btn btn-compact ${u.isBanned ? 'btn-ghost' : 'btn-danger'}`} onClick={() => toggleBan(u)}>{u.isBanned ? 'Unban' : 'Ban'}</button>
                    <button type="button" className="btn btn-ghost btn-compact" onClick={() => cancelSubscription(u)} disabled={!u.subscription?.stripeSubscriptionId || u.subscription.status === 'canceled'}>Cancel subscription</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>

        {users.length === 0 && !loading && !error ? <p>No accounts found.</p> : null}

        <AdminPagination list={list} />
      </div>
    </AdminLayout>
  )
}
