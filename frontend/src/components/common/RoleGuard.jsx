import { Link, Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '@/store'
import LoadingSpinner from './LoadingSpinner'

const isEntitled = (subscription = {}) => {
  const status = subscription?.status
  if (!status) return false
  if (status === 'active' || status === 'trialing') {
    if (subscription?.expiresAt && new Date(subscription.expiresAt) < new Date()) return false
    return true
  }
  return false
}

/** A closed door says why, and shows the way out: the admin pages have no other link here. */
const Closed = ({ title, text, to = '/home', label = 'Go to Home' }) => (
  <div className="page-state">
    <div className="empty">
      <h2>{title}</h2>
      <p>{text}</p>
      <Link className="btn" to={to}>{label}</Link>
    </div>
  </div>
)

export default function RoleGuard({
  children,
  allow = [],
  allowDemo = false,
  requireArtistApproval = false,
  requireSubscription = false,
  requiredPlan = null,
}) {
  const user = useAuthStore((state) => state.user)
  const loading = useAuthStore((state) => state.loading)

  // Only while nobody is known. The login is renewed every few minutes, and a form in here would lose what was typed.
  if (!user) return loading ? <LoadingSpinner label="Loading your access…" /> : <Navigate to="/login" replace />

  if (user.isBanned) {
    return <Closed title="Your account has been suspended" text="You cannot open this page." />
  }

  if (allow.length > 0 && !allow.includes(user.role) && !(allowDemo && user.isDemo)) {
    return <Closed title="This page is closed" text="You do not have access to this page." />
  }

  if (requireArtistApproval) {
    const approvalStatus = user.artistVerification?.status || 'none'

    if (user.role !== 'artist' || approvalStatus !== 'approved') {
      return <Closed title="Only for artists" text="You can ask for artist access in your profile." to="/profile" label="Open profile" />
    }
  }

  if (requireSubscription) {
    const subscription = user.subscription || {}
    if (!isEntitled(subscription)) {
      return <Closed title="Only with a paid plan" text="Choose a plan to open this page." to="/billing" label="See the plans" />
    }
  }

  if (requiredPlan) {
    const subscription = user.subscription || {}
    const plan = String(subscription.plan || 'free').toLowerCase()
    if (plan !== String(requiredPlan).toLowerCase() || !isEntitled(subscription)) {
      return <Closed title={`Only with the ${requiredPlan} plan`} text="Change your plan to open this page." to="/billing" label="See the plans" />
    }
  }

  return children || <Outlet />
}
