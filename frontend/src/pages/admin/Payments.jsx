import { useAdminPayments } from '@/features/admin/useAdminData'
import { formatMoney } from '@/utils/money'
import { getPlanName } from '@/utils/planText'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import AdminPagination from './components/AdminPagination'

export default function Payments() {
  const list = useAdminPayments()
  const { items: payments, loading, error, pagination } = list

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Payments" meta={loading ? 'Loading…' : `${pagination.totalItems || 0} payments`} />
        {error ? <p className="error-banner" role="alert">{error}</p> : null}
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>User</th><th>Plan</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment._id}>
                  <td>{payment.user?.username || 'Unknown user'}</td>
                  <td>{getPlanName({ key: payment.plan })}, {payment.billingInterval}</td>
                  <td>{formatMoney(payment.amount, payment.currency)}</td>
                  <td>{payment.createdAt ? new Date(payment.createdAt).toLocaleString() : '—'}</td>
                  <td><span className={`admin-status admin-status--${payment.status}`}>{payment.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {payments.length === 0 && !loading && !error ? <p>No payments yet.</p> : null}

        <AdminPagination list={list} />
      </div>
    </AdminLayout>
  )
}
