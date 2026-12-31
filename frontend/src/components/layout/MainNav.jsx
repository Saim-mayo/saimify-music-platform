import { Link, NavLink, useLocation } from 'react-router-dom'
import SaimifyLogo from '@/components/SaimifyLogo'
import { Avatar, Icon } from '@/components/ui'
import useNavAway from '@/hooks/useNavAway'
import { requestSearchFocus, useAuthStore, useNotificationStore } from '@/store'
import { canSeeAdmin, isArtistApproved } from '@/utils/authValidation'
import { isCalm } from '@/utils/motion'
import { getActiveRoute, navItems } from '@/utils/navigation'

// Not everybody has these two, and only a laptop has room for them here. The profile page has them, too.
const extraItemsFor = (user) => [
  isArtistApproved(user) && { to: '/artist', label: 'Artist Studio', icon: 'artist' },
  canSeeAdmin(user) && { to: '/admin', label: 'Admin', icon: 'admin' },
].filter(Boolean)

/** The way through the app: at the bottom of a phone, on the left of a laptop. */
export default function MainNav() {
  const { pathname } = useLocation()
  const user = useAuthStore((state) => state.user)
  const unreadCount = useNotificationStore((state) => state.unreadCount)
  useNavAway(pathname)

  const activePath = getActiveRoute(pathname)
  const items = [...navItems, ...extraItemsFor(user)]
  const spot = items.findIndex((item) => item.to === activePath)
  // Only seen where the bell is not: on Home while a song plays, see frame.css.
  const newsAt = (path) => (path === '/profile' ? unreadCount : 0)

  // The page that is open already: back to its top, like in every app of a phone.
  const tapAgain = (event, path) => {
    if (path !== pathname) return
    event.preventDefault()
    window.scrollTo({ top: 0, behavior: isCalm() ? 'auto' : 'smooth' })
    if (path === '/search') requestSearchFocus()
  }

  return (
    // One spot of light walks to the page you are on. On a page without a place here it goes out.
    <nav className={`main-nav${spot < 0 ? ' is-dark' : ''}`} style={{ '--tab': Math.max(spot, 0) }} aria-label="Main">
      <Link className="main-nav-logo wide-only" to="/home" aria-label="Saimify home"><SaimifyLogo size={44} aria-hidden="true" /></Link>
      {items.map((item, index) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={`${index === spot ? 'is-active' : ''}${index < navItems.length ? '' : ' wide-only'}`}
          onClick={(event) => tapAgain(event, item.to)}
          aria-label={newsAt(item.to) ? `${item.label}, ${unreadCount} new notifications` : undefined}
        >
          {item.icon ? <Icon name={item.icon} size={24} /> : <Avatar user={user} />}
          <span>{item.label}</span>
          {newsAt(item.to) ? <span className="count">{unreadCount > 99 ? '99+' : unreadCount}</span> : null}
        </NavLink>
      ))}
    </nav>
  )
}
