import axios from 'axios'
import { runtime } from '@/config/runtime'
import { waitForServer } from './wakeServer'

// Use same-origin proxy during development to avoid third-party cookie issues.
// In dev, Vite serves the app and proxies `/api` to the backend; the
// browser sees requests as same-origin so cookies set by the server are
// included on subsequent requests. In production, prefer an explicit
// VITE_API_BASE_URL if provided.
const apiClient = axios.create({
  baseURL: runtime.apiBaseUrl,
  withCredentials: true,
  timeout: 20000,
})

const UPLOAD_TIMEOUT_MS = 120000
// The last seconds of a login: a question could arrive too late.
const SPARE_MS = 30000

// The hosting refuses requests above 4.5 MB with an answer of its own that says
// nothing useful to the user, so stop them here.
const prepareUpload = (config) => {
  const bytes = [...config.data.values()].reduce((sum, value) => sum + (value.size || 0), 0)
  if (bytes > runtime.maxUploadMb * 1024 * 1024) {
    const message = `Your files are too large. The limit is ${runtime.maxUploadMb} MB in total.`
    throw Object.assign(new Error(message), { response: { status: 413, data: { message } } })
  }
  config.timeout = UPLOAD_TIMEOUT_MS
}

// The free server sleeps when nobody uses it. Hold the first requests back until
// it is awake, otherwise the first visitor only sees errors.
apiClient.interceptors.request.use(async (config) => {
  if (config.data instanceof FormData) prepareUpload(config)
  await waitForServer()
  if (sessionActive && !isAuthRoute(config.url) && isLoginOld()) {
    await refreshSession().catch((error) => {
      if (isInvalidSessionError(error)) throw error
      // Only a bad connection: the question itself shows whether it is back.
    })
  }
  return config
})

let refreshPromise = null
let refreshChannel = null
let sessionActive = false
let onSessionEnd = () => {}
const refreshLockName = 'saimify-refresh-token'
const refreshSignalKey = 'saimify-refresh-token-signal'

const isAuthRoute = (url = '') => /\/auth\/(login|register|demo|refresh-token|logout|forgot-password|reset-password|verify-email|resend-verification)/.test(url)

/** The server says no. A bad connection is no answer, it ends nothing. */
export const isInvalidSessionError = (error) => [401, 403].includes(error?.response?.status)

/** What the app does when the login cannot be renewed any more. It runs once, also when many questions wait for the answer. */
export const setSessionEndHandler = (handler) => {
  onSessionEnd = handler
}

export const refreshSession = () => {
  if (!sessionActive) {
    return Promise.reject(Object.assign(new Error('Session inactive'), { response: { status: 401 } }))
  }
  if (!refreshPromise) {
    refreshPromise = coordinateRefresh()
      .catch((error) => {
        if (sessionActive && isInvalidSessionError(error)) {
          setSessionActive(false)
          onSessionEnd()
        }
        throw error
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

export const setSessionActive = (active) => {
  sessionActive = Boolean(active)
  if (!sessionActive) refreshPromise = null
}

const refreshRequest = () => apiClient.post('/auth/refresh-token')

const getRefreshChannel = () => {
  if (!refreshChannel && typeof BroadcastChannel !== 'undefined') {
    refreshChannel = new BroadcastChannel(refreshLockName)
  }
  return refreshChannel
}

const readRefreshSignal = () => {
  try {
    return JSON.parse(window.localStorage.getItem(refreshSignalKey) || 'null')
  } catch {
    // Storage may be unavailable in private browsing.
    return null
  }
}

// A login lives 15 minutes. A phone that slept longer wakes up with an old one, and its first question would fail.
const isLoginOld = () => {
  const last = readRefreshSignal()
  return Boolean(last?.ok) && Date.now() - last.at > runtime.accessTokenExpiresMs - SPARE_MS
}

const publishRefreshSignal = (ok, status) => {
  const signal = { ok, status, at: Date.now() }
  try {
    window.localStorage.setItem(refreshSignalKey, JSON.stringify(signal))
  } catch {
    // Storage may be unavailable in private browsing; BroadcastChannel is enough there.
  }
  getRefreshChannel()?.postMessage(signal)
}

const SIGNAL_WAIT_MS = 15000

const waitForRefreshSignal = (startedAt = Date.now()) => {
  const channel = getRefreshChannel()

  return new Promise((resolve, reject) => {
    let settled = false
    let timer

    const cleanup = () => {
      window.removeEventListener('storage', onStorage)
      channel?.removeEventListener('message', onMessage)
      window.clearTimeout(timer)
    }

    const finish = (signal) => {
      if (settled) return
      settled = true
      cleanup()
      if (signal?.ok) {
        resolve({ data: { sharedRefresh: true } })
      } else {
        // Without a status the other tab had a bad connection, or it did not say anything.
        reject(Object.assign(new Error('Shared refresh failed'), signal?.status ? { response: { status: signal.status } } : {}))
      }
    }

    const onStorage = (event) => {
      if (event.key !== refreshSignalKey || !event.newValue) return
      try {
        const signal = JSON.parse(event.newValue)
        if (signal.at > startedAt) finish(signal)
      } catch {
        // Ignore malformed coordination data.
      }
    }

    const onMessage = (event) => {
      if (event.data?.at > startedAt) finish(event.data)
    }

    window.addEventListener('storage', onStorage)
    channel?.addEventListener('message', onMessage)

    const poll = () => {
      if (settled) return
      const signal = readRefreshSignal()
      if (signal?.at > startedAt) return finish(signal)
      if (Date.now() - startedAt >= SIGNAL_WAIT_MS) {
        finish({ ok: false })
        return
      }
      timer = window.setTimeout(poll, 100)
    }
    poll()
  })
}

const coordinateRefresh = async () => {
  const coordinationStartedAt = Date.now()

  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    let ownerResult
    await navigator.locks.request(refreshLockName, { ifAvailable: true }, async (lock) => {
      if (!lock) return
      try {
        ownerResult = await refreshRequest()
        publishRefreshSignal(true)
      } catch (error) {
        publishRefreshSignal(false, error.response?.status)
        throw error
      }
    })
    return ownerResult || waitForRefreshSignal(coordinationStartedAt)
  }

  const ownerId = `${Date.now()}-${Math.random()}`
  let ownsFallbackLock = false
  try {
    const currentLock = window.localStorage.getItem(refreshLockName)
    // It begins with its time. A tab that was closed in the middle leaves it behind, and nobody else would take it away.
    const isLeftBehind = Date.now() - Number.parseInt(currentLock, 10) > SIGNAL_WAIT_MS
    if (!currentLock || isLeftBehind) {
      window.localStorage.setItem(refreshLockName, ownerId)
      ownsFallbackLock = window.localStorage.getItem(refreshLockName) === ownerId
    }
  } catch {
    ownsFallbackLock = true
  }

  if (!ownsFallbackLock) return waitForRefreshSignal(coordinationStartedAt)

  try {
    const response = await refreshRequest()
    publishRefreshSignal(true)
    return response
  } catch (error) {
    publishRefreshSignal(false, error.response?.status)
    throw error
  } finally {
    try {
      if (window.localStorage.getItem(refreshLockName) === ownerId) {
        window.localStorage.removeItem(refreshLockName)
      }
    } catch {
      // Ignore unavailable storage.
    }
  }
}

apiClient.interceptors.response.use(
  (response) => {
    // These two start a new login, so its time begins now.
    if (/\/auth\/(login|demo)$/.test(response.config?.url)) publishRefreshSignal(true)
    return response
  },
  async (error) => {
    const originalRequest = error.config
    const status = error.response?.status
    const isRefreshRequest = originalRequest?.url?.includes('/auth/refresh-token')

    if (!originalRequest || isRefreshRequest || status !== 401 || isAuthRoute(originalRequest?.url) || !sessionActive) {
      return Promise.reject(error)
    }

    originalRequest._retryCount = originalRequest._retryCount ?? 0
    if (originalRequest._retryCount >= 1) {
      return Promise.reject(error)
    }

    originalRequest._retryCount += 1

    try {
      await refreshSession()
      return apiClient(originalRequest)
    } catch (refreshError) {
      return Promise.reject(refreshError)
    }
  },
)

export default apiClient
