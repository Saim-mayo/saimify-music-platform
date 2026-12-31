import { Link } from 'react-router-dom'
import { useAuthStore } from '@/store'
import { daysLeft, sayWhen } from '@/utils/demoDays'

/** Tells a visitor of the demo what is open, and how long it is kept. */
export default function DemoNotice() {
  const user = useAuthStore((state) => state.user)
  if (!user?.isDemo) return null

  return (
    <p className="demo-notice">
      Demo account: every feature is open. It ends {sayWhen(daysLeft(user.demoEndsAt))}, then everything in it is deleted.{' '}
      <Link to="/register">Create a free account</Link>
    </p>
  )
}
