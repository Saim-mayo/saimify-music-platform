import { useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import SaimifyLogo from '@/components/SaimifyLogo'
import { Icon } from '@/components/ui'
import { runtime } from '@/config/runtime'
import { useAuthStore, useNotificationStore, useThemeStore } from '@/store'
import { mainPaths, pageTitles } from '@/utils/navigation'

function Brand() {
  return (
    <Link className="brand" to="/home" aria-label="Saimify home">
      <SaimifyLogo size={34} aria-hidden="true" />
      <span>
        <strong>Saimify</strong>
        <small>by Muhammad Saim Akhtar</small>
      </span>
    </Link>
  )
}

/** The first line of a page: its name, the way back, and the bell. */
export default function Navbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const unreadCount = useNotificationStore((state) => state.unreadCount)
  const refreshUnreadCount = useNotificationStore((state) => state.refreshUnreadCount)
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggleTheme)

  useEffect(() => {
    if (!isAuthenticated) return undefined
    const refresh = () => refreshUnreadCount().catch(() => {})
    refresh()
    const interval = window.setInterval(refresh, runtime.unreadRefreshMs)
    return () => window.clearInterval(interval)
  }, [isAuthenticated, refreshUnreadCount])

  if (!isAuthenticated) {
    return (
      <header className="topbar">
        <Brand />
        <Link to="/login" className="btn btn-ghost">Log in</Link>
        <Link to="/register" className="btn btn-primary">Join</Link>
      </header>
    )
  }

  // Opened by its own link, a page has nothing to go back to.
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/home'))
  const title = pageTitles[pathname]

  return (
    <header className="topbar">
      {mainPaths.includes(pathname) ? null : (
        <button type="button" className="key topbar-back" onClick={goBack} aria-label="Go back"><Icon name="back" size={24} /></button>
      )}
      {pathname === '/home' ? <Brand /> : null}
      {title ? <h1>{title}</h1> : <span className="topbar-gap" />}

      <button type="button" className="key wide-only" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={22} />
      </button>
      <Link className="key" to="/notifications" aria-label={unreadCount ? `Notifications, ${unreadCount} new` : 'Notifications'}>
        <Icon name="bell" size={23} />
        {unreadCount ? <span className="count">{unreadCount > 99 ? '99+' : unreadCount}</span> : null}
      </Link>
    </header>
  )
}
