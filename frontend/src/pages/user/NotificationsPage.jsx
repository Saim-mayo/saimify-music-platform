import { useCallback, useEffect, useState } from 'react'
import { useAuthStore, useNotificationStore } from '@/store'
import { showToast } from '@/utils/toast'

const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0)

// "5 min ago", "Yesterday", "12 Dec": short, because it stands beside the title.
const sayWhen = (date) => {
  const minutes = Math.floor((Date.now() - date) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`

  // Rounded, because the days when the clock is changed have 23 or 25 hours.
  const days = Math.round((startOfDay(Date.now()) - startOfDay(date)) / 86400000)
  if (days < 1) return `${Math.floor(minutes / 60)} h ago`
  if (days === 1) return 'Yesterday'
  const isThisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: isThisYear ? undefined : 'numeric' })
}

const sayExactly = (date) => date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// The store has the words for what went wrong. As a toast they are seen from everywhere in the list.
const attempt = (change) => change().catch(() => {
  showToast({ message: useNotificationStore.getState().error, tone: 'error' })
})

// The store still has the messages of somebody who has logged out. And a new message moves the
// others one page on, so the same one can come twice.
const ownOnce = (items, userId) => {
  const own = items.filter((item) => item.isGlobal || item.recipientId === userId)
  return [...new Map(own.map((item) => [item._id, item])).values()]
}

/** What the app has to say to the user. A tap opens a message, and then it is read. */
export default function NotificationsPage() {
  const userId = useAuthStore((state) => state.user?._id)
  const { items, unreadCount, loading, error, page, totalPages, refresh, loadMore, markAllAsRead } = useNotificationStore()
  const [answer, setAnswer] = useState('') // '', 'came' or 'failed'
  const [isMarking, setIsMarking] = useState(false)
  const notices = ownOnce(items, userId)

  const load = useCallback(() => {
    setAnswer('')
    refresh().then(() => setAnswer('came'), () => setAnswer('failed'))
  }, [refresh])

  useEffect(() => { load() }, [load])

  const markAll = async () => {
    setIsMarking(true)
    await attempt(markAllAsRead)
    setIsMarking(false)
  }

  return (
    <div className="content-shell notices">
      {answer === 'failed' ? (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-compact" onClick={load}>Retry</button>
        </div>
      ) : null}

      {!notices.length && !answer ? (
        <div className="notices-wait" role="status" aria-label="Loading notifications">
          {[1, 2, 3, 4, 5, 6].map((row) => <span className="ghost notice-ghost" key={row} />)}
        </div>
      ) : null}

      {notices.length ? (
        <>
          <div className="notices-top">
            <span className="note" role="status">{unreadCount ? `${unreadCount} new` : 'All read'}</span>
            {unreadCount ? <button type="button" className="chip" onClick={markAll} disabled={isMarking}>Mark all as read</button> : null}
          </div>
          <ul>{notices.map((notice) => <Notice key={notice._id} notice={notice} />)}</ul>
          {page < totalPages ? (
            <button type="button" className="btn btn-ghost notices-more" onClick={() => attempt(loadMore)} disabled={loading}>{loading ? 'Loading…' : 'Load more'}</button>
          ) : null}
        </>
      ) : null}

      {!notices.length && answer === 'came' ? <div className="empty"><p>You have no notifications yet.</p></div> : null}
    </div>
  )
}

/** One message: two lines of it, and after a tap all of it. */
function Notice({ notice }) {
  const { _id, title, message, createdAt, read } = notice
  const [isOpen, setIsOpen] = useState(false)
  const [isMarking, setIsMarking] = useState(false)
  const date = new Date(createdAt)

  const tap = async () => {
    setIsOpen(!isOpen)
    if (read || isMarking) return
    setIsMarking(true)
    await attempt(() => useNotificationStore.getState().markAsRead(_id))
    setIsMarking(false)
  }

  return (
    <li>
      <button type="button" className="notice" aria-expanded={isOpen} onClick={tap}>
        {read || isMarking ? null : <i className="notice-dot" role="img" aria-label="New" />}
        <strong>{title}</strong>
        <time dateTime={createdAt}>{sayWhen(date)}</time>
        <span className="notice-text">{message}</span>
        {isOpen ? <small>{sayExactly(date)}</small> : null}
      </button>
    </li>
  )
}
