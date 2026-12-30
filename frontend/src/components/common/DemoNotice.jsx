import { Link } from 'react-router-dom'
import { useAuthStore } from '@/store'

/** Tells a visitor of the demo that nothing here is kept. */
export default function DemoNotice() {
  const isDemo = useAuthStore((state) => Boolean(state.user?.isDemo))
  if (!isDemo) return null

  return (
    <p className="demo-notice">
      Demo account: everything is deleted after a day.{' '}
      <Link to="/register">Create a free account</Link>
    </p>
  )
}
