import { useState } from 'react'

const initialsOf = (name) => name.split('@')[0].split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('') || '?'

/** The picture of a user, or the first letters of the name. */
export default function Avatar({ user, className = '' }) {
  const [failedUrl, setFailedUrl] = useState('')
  const name = user?.name || user?.username || ''
  const url = user?.avatar

  return (
    <span className={`avatar ${className}`.trim()} aria-hidden="true">
      {url && url !== failedUrl ? <img src={url} alt="" onError={() => setFailedUrl(url)} /> : initialsOf(name)}
    </span>
  )
}
