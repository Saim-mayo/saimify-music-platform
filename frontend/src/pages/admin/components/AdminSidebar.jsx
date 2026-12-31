import { useLayoutEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'

const links = [
  ['Dashboard', '/admin/dashboard'],
  ['Users', '/admin/users'],
  ['Artist requests', '/admin/artists'],
  ['Songs', '/admin/songs'],
  ['Albums', '/admin/albums'],
  ['Playlists', '/admin/playlists'],
  ['Analytics', '/admin/analytics'],
  ['Reports', '/admin/reports'],
  ['Payments', '/admin/payments'],
  ['Subscriptions', '/admin/subscriptions'],
  ['Settings', '/admin/settings'],
]

export default function AdminSidebar() {
  const nav = useRef(null)

  // On a phone the links are one long row, and every page builds it again: bring the open page into sight.
  useLayoutEffect(() => {
    const open = nav.current.querySelector('.is-active')
    if (open) nav.current.scrollLeft = open.offsetLeft - (nav.current.clientWidth - open.offsetWidth) / 2
  }, [])

  return (
    <nav className="admin-nav" ref={nav} aria-label="Admin pages">
      {links.map(([label, path]) => (
        <NavLink key={path} to={path} className={({ isActive }) => `admin-link ${isActive ? 'is-active' : ''}`}>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
