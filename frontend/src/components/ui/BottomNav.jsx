import { useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import useNavItems from '@/hooks/useNavItems'
import MobileNavDrawer from './MobileNavDrawer'
import Icon from './Icon'
import { getActiveRoute } from '@/utils/navigation'

export default function BottomNav() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const triggerRef = useRef(null)
  const location = useLocation()
  const { sidebarItems, accountItems, isAuthenticated } = useNavItems()

  const coreBottomRoutes = new Set(['/home', '/search', '/library', '/profile'])
  // Build bottom nav visible items from the single source of truth (sidebarItems + accountItems)
  const visibleItems = sidebarItems.filter((item) => coreBottomRoutes.has(item.to))
  if (isAuthenticated) {
    const profileItem = accountItems.find((it) => it.to === '/profile')
    if (profileItem && !visibleItems.some((it) => it.to === '/profile')) visibleItems.push(profileItem)
  }
  const drawerItems = [
    ...sidebarItems.filter((item) => !coreBottomRoutes.has(item.to)),
    ...accountItems,
  ]
  const showMoreButton = drawerItems.length > 0

  const activePath = getActiveRoute(location.pathname)
  const inDrawer = drawerOpen || drawerItems.some((item) => item.to === activePath)
  const spot = inDrawer ? visibleItems.length : visibleItems.findIndex((item) => item.to === activePath)

  return (
    <>
      {/* One spot of light walks to the page you are on. On a page without a button it goes out. */}
      <nav
        className={`bottom-nav${spot < 0 ? ' is-dark' : ''}`}
        style={{ '--tabs': visibleItems.length + (showMoreButton ? 1 : 0), '--tab': Math.max(spot, 0) }}
        aria-label="Primary navigation"
      >
        {visibleItems.map((item) => {
          const isActive = activePath === item.to
          return (
            <NavLink key={item.to} to={item.to} className={() => `bottom-nav-item${isActive ? ' is-active' : ''}`}>
              <Icon name={item.icon} className="bottom-nav-icon" size={24} />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
        {showMoreButton ? (
          <button type="button" ref={triggerRef} className="bottom-nav-item bottom-nav-item--button" onClick={() => setDrawerOpen(true)} aria-label="Open more navigation options">
            <Icon name="menu" className="bottom-nav-icon" size={24} />
            <span>More</span>
          </button>
        ) : null}
      </nav>
      <MobileNavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} triggerRef={triggerRef} location={location} items={drawerItems} />
    </>
  )
}
