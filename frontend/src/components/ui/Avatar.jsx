import { useState } from 'react'
import { getInitials } from '@/utils/initials'

/** The picture of a user, or the first letters of the name. */
export default function Avatar({ user, className = '' }) {
  const [failedUrl, setFailedUrl] = useState('')
  const name = user?.name || user?.username || ''
  const url = user?.avatar

  return (
    <span className={`avatar ${className}`.trim()} aria-hidden="true">
      {url && url !== failedUrl ? <img src={url} alt="" onError={() => setFailedUrl(url)} /> : getInitials(name.split('@')[0]) || '?'}
    </span>
  )
}
