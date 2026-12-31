import { Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/store'
import DemoReminder from './DemoReminder'
import LoadingSpinner from './LoadingSpinner'

export default function ProtectedRoute({ children }) {
  const location = useLocation()
  const { isAuthenticated, initialized, serverError, loading, fetchMe } = useAuthStore()

  if (!initialized || (serverError && loading)) {
    return <LoadingSpinner label="Loading your session…" />
  }

  // Not the same as logged out: the user stays here and can try again.
  if (serverError) {
    return (
      <div className="error-banner" role="alert">
        <span>We cannot reach the server right now. Please try again in a moment.</span>
        <button type="button" className="btn btn-ghost btn-compact" onClick={fetchMe}>Try again</button>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace state={{ from: location }} />
  }

  // The reminder stands beside a page: an address that only leads to another one would take it along.
  return <>{children}<DemoReminder /></>
}
