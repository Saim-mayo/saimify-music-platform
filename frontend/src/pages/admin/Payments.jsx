import { useAdminPayments } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'

export default function Payments() {
  const { history, loading } = useAdminPayments()

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Payments" meta={loading ? 'Loading…' : `${history.length} payments`} />
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Date</th><th>User</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h._id}><td>{h.createdAt ? new Date(h.createdAt).toLocaleString() : '—'}</td><td>{h.user?.email || 'Unknown user'}</td><td>{h.amount} {h.currency || ''}</td><td><span className={`admin-status admin-status--${h.status || 'pending'}`}>{h.status || 'pending'}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !history.length ? <p>No payments yet.</p> : null}
      </div>
    </AdminLayout>
  )
}
