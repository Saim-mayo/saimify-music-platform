import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui'

const SHOWN_MS = { success: 3500, info: 3500, error: 7000 }
const READING_MS = 70 // for each letter of a long message

/** The messages of the app, one at a time. Every part sends them with showToast(). */
export default function Toast() {
  const navigate = useNavigate()
  const page = useRef(null)
  const [toast, setToast] = useState(null)
  const [place, setPlace] = useState(null)

  useEffect(() => {
    const show = ({ detail, timeStamp }) => {
      if (!detail?.message) return
      // A sheet lies over the page, and nothing behind it can be pressed. So the message comes into the sheet,
      // and when the sheet closes, it goes on in the page.
      const sheet = [...document.querySelectorAll('.sheet[open]:not(.is-leaving)')].at(-1)
      sheet?.addEventListener('close', () => setPlace(page.current), { once: true })
      setPlace(sheet?.querySelector(':scope > .toast-place') || page.current)
      // The time makes every message a new one, also the same text twice.
      setToast({ ...detail, tone: detail.tone || 'info', id: timeStamp })
    }
    window.addEventListener('toast', show)
    return () => window.removeEventListener('toast', show)
  }, [])

  // A message goes by itself. One with a button waits for the answer.
  useEffect(() => {
    if (!toast || toast.action) return undefined
    const shownMs = Math.max(SHOWN_MS[toast.tone] || SHOWN_MS.info, String(toast.message).length * READING_MS)
    const timer = window.setTimeout(() => setToast(null), shownMs)
    return () => window.clearTimeout(timer)
  }, [toast])

  const act = () => {
    setToast(null)
    if (toast.action.type === 'navigate' && typeof toast.action.to === 'string') navigate(toast.action.to)
  }

  return (
    <>
      {/* The place is always there: a screen reader only reads what changes inside of it. */}
      <div className="toast-place" role="status" aria-live="polite" ref={page} />
      {toast ? createPortal(
        <div className={`toast toast-${toast.tone}`} key={toast.id}>
          <span>{toast.message}</span>
          {toast.actionLabel && toast.action ? <button type="button" className="toast-action" onClick={act}>{toast.actionLabel}</button> : null}
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="Dismiss notification"><Icon name="close" size={18} /></button>
        </div>,
        place,
      ) : null}
    </>
  )
}
