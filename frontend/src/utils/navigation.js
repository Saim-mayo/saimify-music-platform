export const publicPaths = [
  '/welcome',
  '/login',
  '/register',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/auth/google/callback',
]

/** The places of the navigation: as many as a phone has room for. The sign of the profile is the picture of the user. */
export const navItems = [
  { to: '/home', label: 'Home', icon: 'home' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/library', label: 'Library', icon: 'library' },
  { to: '/billing', label: 'Billing', icon: 'billing' },
  { to: '/profile', label: 'Profile' },
]

/** The pages of the navigation. Every other page has a way back. */
export const mainPaths = navItems.map((item) => item.to)

/** Pages whose name stands in the first line of the frame. The others have a heading of their own. */
export const pageTitles = {
  '/search': 'Search',
  '/library': 'Your library',
  '/player': 'Player',
  '/profile': 'Profile',
  '/billing': 'Billing',
  '/notifications': 'Notifications',
  '/artist': 'Artist Studio',
}

const otherNames = {
  '/home': 'Home',
  '/login': 'Log in',
  '/register': 'Create account',
  '/verify-email': 'Verify your email',
  '/forgot-password': 'Forgot password',
  '/reset-password': 'New password',
  '/playlists': 'Playlist',
  '/albums': 'Album',
  '/admin': 'Admin',
}

/** For the tab of the browser. Welcome has none: there the name of the app is enough. */
export const getPageName = (pathname) => {
  const [, first] = pathname.split('/')
  return pageTitles[pathname] || otherNames[`/${first}`] || ''
}

export const getActiveRoute = (pathname) => {
  if (pathname.startsWith('/albums')) return '/albums'
  if (pathname.startsWith('/library')) return '/library'
  if (pathname.startsWith('/playlists')) return '/library'
  if (pathname.startsWith('/search')) return '/search'
  if (pathname.startsWith('/profile')) return '/profile'
  if (pathname.startsWith('/player')) return '/player'
  if (pathname.startsWith('/billing')) return '/billing'
  if (pathname.startsWith('/notifications')) return '/notifications'
  if (pathname.startsWith('/artist')) return '/artist'
  if (pathname.startsWith('/admin')) return '/admin'
  if (pathname === '/' || pathname === '') return '/home'
  return pathname
}
