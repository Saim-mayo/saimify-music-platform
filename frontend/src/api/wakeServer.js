import { runtime } from '@/config/runtime'

const RETRY_DELAY_MS = 2000
const REQUEST_TIMEOUT_MS = 15000
const GIVE_UP_AFTER_MS = 90000
const SHOW_NOTICE_AFTER_MS = 2500

let wakePromise = null
let isSlow = false
const listeners = new Set()

const setSlow = (value) => {
  if (isSlow === value) return
  isSlow = value
  listeners.forEach((listener) => listener())
}

export const subscribeToWake = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const isServerWaking = () => isSlow

const isServerUp = async () => {
  try {
    const response = await fetch(`${runtime.apiBaseUrl}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    // The hosting can answer with its own loading page, so the status code
    // alone does not prove that our server is running.
    return response.ok && (await response.json()).status === 'ok'
  } catch {
    return false
  }
}

const wake = async () => {
  const startedAt = Date.now()
  const noticeTimer = setTimeout(() => setSlow(true), SHOW_NOTICE_AFTER_MS)

  try {
    while (!(await isServerUp())) {
      if (Date.now() - startedAt >= GIVE_UP_AFTER_MS) {
        // Let the requests run and show their own error. The next one tries again.
        wakePromise = null
        return
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  } finally {
    clearTimeout(noticeTimer)
    setSlow(false)
  }
}

/** Resolves when the server answers, or after 90 seconds. Never rejects. */
export const waitForServer = () => {
  wakePromise ??= wake()
  return wakePromise
}
