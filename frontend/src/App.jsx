import { lazy, Suspense, useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { LoadingSpinner, PageBoundary, ProtectedRoute, RoleGuard, Toast } from '@/components/common'
import ServerWakeNotice from '@/components/common/ServerWakeNotice'
import { MainNav, Navbar, SkipKeys } from '@/components/layout'
import Player from '@/components/player/Player'
import { Light } from '@/components/ui'
import Home from '@/pages/user/Home'
import { useAuthStore } from '@/store'
import usePageEnter from '@/hooks/usePageEnter'
import usePageTitle from '@/hooks/usePageTitle'
import useSessionRefresh from '@/hooks/useSessionRefresh'
import keepFocus from '@/utils/keepFocus'
import { publicPaths } from '@/utils/navigation'
import { runtime } from '@/config/runtime'
import { waitForServer } from '@/api/wakeServer'

// Every page is a file of its own and comes when it is needed. These few are fetched as soon as
// the first page stands, so a tap on them never waits.
const nextPages = {
  search: () => import('@/pages/user/Search'),
  library: () => import('@/pages/user/Library'),
  playlist: () => import('@/pages/user/PlaylistView'),
  album: () => import('@/pages/user/AlbumDetail'),
  player: () => import('@/pages/user/MusicPlayer'),
}
const Search = lazy(nextPages.search)
const Library = lazy(nextPages.library)
const PlaylistView = lazy(nextPages.playlist)
const AlbumDetail = lazy(nextPages.album)
const MusicPlayer = lazy(nextPages.player)
const Profile = lazy(() => import('@/pages/user/Profile'))
const BillingPage = lazy(() => import('@/pages/user/BillingPage'))
const NotificationsPage = lazy(() => import('@/pages/user/NotificationsPage'))
const ArtistUpload = lazy(() => import('@/pages/artist/ArtistUpload'))
const AdminRoutes = lazy(() => import('@/pages/admin'))
const Welcome = lazy(() => import('@/pages/auth/Welcome'))
const Login = lazy(() => import('@/pages/auth/Login'))
const Register = lazy(() => import('@/pages/auth/Register'))
const VerifyEmail = lazy(() => import('@/pages/auth/VerifyEmail'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'))
const OAuthCallback = lazy(() => import('@/pages/auth/OAuthCallback'))

const PAGES_AFTER_MS = 1500

const isPublicPath = (pathname) => publicPaths.some((path) => pathname.startsWith(path))

function AppFrame() {
  const { pathname } = useLocation()
  const pageRef = usePageEnter()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isPublic = isPublicPath(pathname)
  usePageTitle(pathname)

  useEffect(() => {
    if (!isAuthenticated) return undefined
    const timer = window.setTimeout(() => {
      Object.values(nextPages).forEach((load) => load().catch(() => {}))
    }, PAGES_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [isAuthenticated])

  if (pathname.startsWith('/admin')) {
    return (
      <div className="app-frame admin-route">
        <Toast />
        <Suspense fallback={<LoadingSpinner />}>
          <PageBoundary>
            <Routes>
              <Route path="/admin/*" element={<ProtectedRoute><RoleGuard allow={['admin']} allowDemo><AdminRoutes /></RoleGuard></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
            </Routes>
          </PageBoundary>
        </Suspense>
      </div>
    )
  }

  return (
    <div className={`app-frame${isPublic ? ' is-public' : ' has-nav'}${pathname === '/home' ? ' is-home' : ''}`}>
      {!isPublic ? <SkipKeys /> : null}
      <Toast />
      {!isPublic ? <Light /> : null}
      {!isPublic ? <Navbar /> : null}
      {!isPublic ? <MainNav /> : null}
      <div className="main-layout">
        <main className="content-area" ref={pageRef}>
          {/* The old page stays until the new one has arrived: this Suspense is never built again. */}
          <Suspense fallback={<LoadingSpinner />}>
            <PageBoundary key={pathname}>
              <Routes>
                <Route path="/welcome" element={<Welcome />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/auth/google/callback" element={<OAuthCallback />} />
                <Route path="/" element={<Navigate to="/home" replace />} />
                <Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} />
                <Route path="/search" element={<ProtectedRoute><Search /></ProtectedRoute>} />
                <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                <Route path="/library" element={<ProtectedRoute><Library /></ProtectedRoute>} />
                <Route path="/playlists" element={<Navigate to="/library" replace />} />
                <Route path="/playlists/:playlistId" element={<ProtectedRoute><PlaylistView /></ProtectedRoute>} />
                <Route path="/player" element={<ProtectedRoute><MusicPlayer /></ProtectedRoute>} />
                <Route path="/artist" element={<ProtectedRoute><RoleGuard requireArtistApproval><ArtistUpload /></RoleGuard></ProtectedRoute>} />
                <Route path="/albums/:albumId" element={<ProtectedRoute><AlbumDetail /></ProtectedRoute>} />
                <Route path="/billing" element={<ProtectedRoute><BillingPage /></ProtectedRoute>} />
                <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </PageBoundary>
          </Suspense>
        </main>
      </div>
      {!isPublic ? <Player /> : null}
    </div>
  )
}

export default function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe)
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const initialized = useAuthStore((s) => s.initialized)
  const hasFetchedMe = useRef(false)

  // Wake the server on every page, so it is ready when a visitor logs in.
  useEffect(() => {
    waitForServer()
  }, [])

  useEffect(() => keepFocus(), [])

  const refreshDelayMs = Math.max(runtime.accessTokenExpiresMs - runtime.accessTokenRefreshLeadMs, runtime.minimumRefreshDelayMs)

  useEffect(() => {
    if (isPublicPath(window.location.pathname)) return
    if (hasFetchedMe.current) return
    hasFetchedMe.current = true
    fetchMe()
  }, [fetchMe])

  useSessionRefresh({ isAuthenticated, refresh: refreshAccessToken, delayMs: refreshDelayMs })

  if (!initialized && !isPublicPath(window.location.pathname)) {
    return <><ServerWakeNotice /><LoadingSpinner label="Preparing your listening space…" /></>
  }

  // The pages have their own net. This one is for the bars and the player: without it an error there leaves an empty page.
  return <><ServerWakeNotice /><PageBoundary><BrowserRouter><AppFrame /></BrowserRouter></PageBoundary></>
}
