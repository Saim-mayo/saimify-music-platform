import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sheet } from '@/components/ui'
import { useAuthStore } from '@/store'
import { isReminderDue, noteReminder } from '@/store/demoMemory'
import { daysLeft, sayWhen } from '@/utils/demoDays'

/** A visitor of the demo hears once on every following day how long the account still lives. */
export default function DemoReminder() {
  const user = useAuthStore((state) => state.user)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const remind = () => {
      if (document.hidden || !isReminderDue(user)) return
      noteReminder()
      setIsOpen(true)
    }
    remind()
    // On a phone the app often stays open over night. Then the next day begins when somebody looks at it again.
    document.addEventListener('visibilitychange', remind)
    return () => document.removeEventListener('visibilitychange', remind)
  }, [user])

  if (!isOpen || !user?.isDemo) return null

  return (
    <Sheet title={`Your demo ends ${sayWhen(daysLeft(user.demoEndsAt))}`} isUnasked onClose={() => setIsOpen(false)}>
      {(leave) => (
        <div className="sheet-form">
          <p className="sheet-text">Then its playlists, likes and uploads are deleted. An account of your own is free, and it stays.</p>
          <Link className="btn btn-primary" to="/register">Create a free account</Link>
          <button type="button" className="btn btn-ghost" onClick={leave}>Keep listening</button>
        </div>
      )}
    </Sheet>
  )
}
