import { useSyncExternalStore } from 'react'
import { isServerWaking, subscribeToWake } from '@/api/wakeServer'

export default function ServerWakeNotice() {
  const waking = useSyncExternalStore(subscribeToWake, isServerWaking)
  if (!waking) return null

  return (
    <div className="server-wake-notice" role="status">
      <div className="spinner" aria-hidden="true"><i /><i /><i /></div>
      <span>The free server is waking up. One moment, please.</span>
    </div>
  )
}
