import { useAdminSubscriptions } from '@/features/admin/useAdminData'
import AdminLayout from './components/AdminLayout'
import AdminPageHeader from './components/AdminPageHeader'
import { getPlanFeatures, getPlanName } from '@/utils/planText'

// Only plans on sale have a price. The Free plan needs none.
const isOnSale = (plan) => plan.key === 'free' || Boolean(plan.prices?.length)

export default function Subscriptions() {
  const { plans, loading } = useAdminSubscriptions()

  return (
    <AdminLayout>
      <div className="admin-subscriptions">
        <AdminPageHeader eyebrow="Revenue operations" title="Subscription plans" description="Understand which plans are available and ready for customers." meta={`${plans.length} plans`} />
        {loading ? <p>Loading…</p> : null}
        <ul className="admin-plan-list">
          {plans.map((p) => (
            <li key={p.key}>
              <span><strong>{getPlanName(p)}</strong><small>{getPlanFeatures(p).join(' • ')}</small></span>
              <span className={`admin-status admin-status--${isOnSale(p) ? 'active' : 'inactive'}`}>{isOnSale(p) ? 'Active' : 'Inactive'}</span>
            </li>
          ))}
          {!loading && !plans.length ? <li className="admin-empty-state"><strong>No plans available</strong><span>Plans will appear here when the catalog is connected.</span></li> : null}
        </ul>
      </div>
    </AdminLayout>
  )
}
