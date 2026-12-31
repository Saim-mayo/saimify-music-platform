import { useAdminSubscriptions } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import { getPlanFeatures, getPlanName } from '@/utils/planText'

// Only plans on sale have a price. The Free plan needs none.
const isOnSale = (plan) => plan.key === 'free' || Boolean(plan.prices?.length)

export default function Subscriptions() {
  const { items: plans, loading, error } = useAdminSubscriptions()

  return (
    <AdminLayout>
      <div className="admin-section">
        <AdminPageHeader title="Subscription plans" meta={loading ? 'Loading…' : `${plans.length} plans`} />
        {error ? <p className="error-banner" role="alert">{error}</p> : null}
        <ul className="admin-list">
          {plans.map((p) => (
            <li key={p.key}>
              <span><strong>{getPlanName(p)}</strong><small>{getPlanFeatures(p).join(' · ')}</small></span>
              <span className={`admin-status admin-status--${isOnSale(p) ? 'active' : 'inactive'}`}>{isOnSale(p) ? 'Active' : 'Inactive'}</span>
            </li>
          ))}
        </ul>
        {!loading && !error && !plans.length ? <p>There are no plans yet.</p> : null}
      </div>
    </AdminLayout>
  )
}
