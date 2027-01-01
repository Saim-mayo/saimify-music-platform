import { create } from 'zustand'
import { runtime } from '@/config/runtime'
import { isInvalidSessionError, setSessionActive, setSessionEndHandler } from '@/api/client'
import { showToast } from '@/utils/toast'
import { usePlayerStore } from './playerStore'
import {
  forgotPassword,
  getMe,
  getMyFeatures,
  login,
  logout,
  register,
  refreshAccessToken as refreshAccessTokenRequest,
  requestArtistVerification,
  resendVerification,
  resetPassword,
  startDemo,
  verifyEmail,
} from '@/api'

const resolveApiUrl = (value = '') => {
  if (!value || typeof value !== 'string') return ''
  if (/^https?:\/\//i.test(value) || value.startsWith('data:')) return value

  // In development we proxy `/api` through Vite, so use a relative
  // path (no host) to keep requests same-origin and avoid third-party
  // cookie restrictions. In production, use VITE_API_BASE_URL when set.
  const base = import.meta.env.DEV ? '' : runtime.apiOrigin

  return value.startsWith('/') ? `${base}${value}` : `${base}/${value}`
}

const normalizeUser = (user) => {
  if (!user || typeof user !== 'object') return null
  if (typeof user.avatar === 'string' && user.avatar) {
    return { ...user, avatar: resolveApiUrl(user.avatar) }
  }
  return user
}

const isRetryableSessionError = (error) => !isInvalidSessionError(error)
const sessionBootstrapRetryDelays = [250, 750, 2000, 4000]

// Grows with every log out. An answer to a question from before it belongs to nobody any more.
let logouts = 0

const loadSession = async () => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await Promise.all([getMe(), getMyFeatures().catch(() => null)])
    } catch (error) {
      const retryDelay = sessionBootstrapRetryDelays[attempt]
      if (!retryDelay || !isRetryableSessionError(error)) throw error
      await new Promise((resolve) => window.setTimeout(resolve, retryDelay))
    }
  }
}

export const useAuthStore = create((set, get) => ({
  user: null,
  features: null,
  isAuthenticated: false,
  // The server did not answer, so nobody knows whether the user is logged in.
  serverError: false,
  initialized: false,
  loading: false,

  async fetchMe() {
    const logoutsBefore = logouts
    const isTooLate = () => logouts !== logoutsBefore
    setSessionActive(true)
    set({ loading: true })
    try {
      const [user, features] = await loadSession()
      if (isTooLate()) return null
      const normalizedUser = normalizeUser(user)
      set({ user: normalizedUser, features, isAuthenticated: Boolean(normalizedUser), serverError: false, initialized: true, loading: false })
      return normalizedUser
    } catch (error) {
      if (isTooLate()) return null
      const currentUser = get().user
      const serverError = !isInvalidSessionError(error)
      if (currentUser && serverError) {
        set({ initialized: true, loading: false })
        return currentUser
      }
      set({ user: null, features: null, isAuthenticated: false, serverError, initialized: true, loading: false })
      return null
    }
  },

  async refreshFeatures() {
    try {
      const features = await getMyFeatures().catch(() => null)
      set({ features })
      return features
    } catch {
      return null
    }
  },

  async login(payload) {
    set({ loading: true })
    try {
      setSessionActive(true)
      const data = await login(payload)
      const user = await get().fetchMe()
      return { ...data, user }
    } catch (error) {
      // Who was logged in before still is: for example a visitor of the demo who tries a wrong password.
      set({ loading: false })
      throw error
    }
  },

  async startDemo() {
    await startDemo()
    return get().fetchMe()
  },

  async register(payload) {
    // No session yet: the user first confirms the email address, then logs in.
    set({ loading: true })
    try {
      return await register(payload)
    } finally {
      set({ loading: false })
    }
  },

  async logout() {
    logouts += 1
    setSessionActive(false)
    usePlayerStore.getState().resetPlayback()
    set({ loading: true })
    try {
      await logout()
      set({ user: null, features: null, isAuthenticated: false, loading: false })
    } catch (error) {
      set({ user: null, features: null, isAuthenticated: false, loading: false })
      throw error
    }
  },

  async requestArtistAccess() {
    set({ loading: true })
    try {
      const data = await requestArtistVerification()
      await get().fetchMe()
      return data
    } finally {
      set({ loading: false })
    }
  },

  async verifyEmail(token) {
    set({ loading: true })
    try {
      return await verifyEmail(token)
    } finally {
      set({ loading: false })
    }
  },

  async resendVerification(payload) {
    set({ loading: true })
    try {
      return await resendVerification(payload)
    } finally {
      set({ loading: false })
    }
  },

  async refreshAccessToken() {
    if (!get().isAuthenticated) {
      setSessionActive(false)
      return null
    }
    set({ loading: true })
    try {
      await refreshAccessTokenRequest()
      const user = await get().fetchMe()
      return user
    } catch (error) {
      if (isInvalidSessionError(error)) {
        set({ user: null, features: null, isAuthenticated: false, loading: false })
      } else {
        set({ loading: false })
      }
      throw error
    } finally {
      set({ loading: false })
    }
  },

  async requestPasswordReset(payload) {
    set({ loading: true })
    try {
      return await forgotPassword(payload)
    } finally {
      set({ loading: false })
    }
  },

  async resetPassword(payload) {
    set({ loading: true })
    try {
      return await resetPassword(payload)
    } finally {
      set({ loading: false })
    }
  },
}))

// The login ended on the server: another tab logged out, or the demo account is gone. Without this the page
// stays as it was, and every question of it fails.
setSessionEndHandler(() => {
  const { user, isAuthenticated } = useAuthStore.getState()
  if (!isAuthenticated) return
  useAuthStore.setState({ user: null, features: null, isAuthenticated: false })
  showToast({ message: user?.isDemo ? 'Your demo has ended. You can start a new one.' : 'Your login has ended. Please log in again.' })
})

/** Runs when another user is logged in, or nobody. What belongs to one user is forgotten there. */
export const onUserChange = (forget) => useAuthStore.subscribe((now, before) => {
  if (now.user?._id !== before.user?._id) forget(before.user)
})

onUserChange(() => usePlayerStore.getState().resetPlayback())
