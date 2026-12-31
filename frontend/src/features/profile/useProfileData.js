import { useCallback, useEffect, useState } from 'react'
import { getApiErrorMessage, getApiFieldErrors, getHistory, setPassword, unwrapCollection, updateProfile, uploadAvatar } from '@/api'
import { useAuthStore, useSubscriptionStore } from '@/store'

const startOfDay = (daysAgo) => {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - daysAgo)
  return day
}

// Short, because it stands beside the artist: "5 min ago", "Yesterday", "28 Dec".
const timeText = (value) => {
  const time = new Date(value || NaN)
  if (Number.isNaN(time.getTime())) return ''

  const minutes = Math.floor((Date.now() - time) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  if (time >= startOfDay(0)) return `${Math.floor(minutes / 60)} h ago`
  if (time >= startOfDay(1)) return 'Yesterday'

  const isThisYear = time.getFullYear() === new Date().getFullYear()
  return time.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: isThisYear ? undefined : 'numeric' })
}

const toPlay = (entry) => {
  const playedAt = entry.playedAt || entry.createdAt
  return { song: entry.song || entry, playedAt, when: timeText(playedAt) }
}

const problemOf = (error, fallback) => {
  const status = error?.response?.status
  // Here the error only says "Network Error" or "Internal Server Error".
  if (!status || status >= 500) return fallback
  // The server names the wrong field, its own message only says "Validation error".
  return Object.values(getApiFieldErrors(error))[0] || getApiErrorMessage(error, fallback)
}

// Every change answers with the text of its problem, or with nothing when it worked.
const attempt = async (request, fallback) => {
  try {
    await request()
    return ''
  } catch (error) {
    return problemOf(error, fallback)
  }
}

const refreshUser = () => useAuthStore.getState().fetchMe()

const saveProfile = (profile) => attempt(async () => {
  await updateProfile(profile)
  await refreshUser()
}, 'Your profile was not saved. Try again.')

const savePicture = (file) => attempt(async () => {
  const formData = new FormData()
  formData.append('avatar', file)
  await uploadAvatar(formData)
  await refreshUser()
}, 'Your picture was not saved. Try again.')

const savePassword = (password) => attempt(() => setPassword(password), 'Your password was not saved. Try again.')

const askForArtistAccess = () => attempt(() => useAuthStore.getState().requestArtistAccess(), 'Your request was not sent. Try again.')

/** What the profile page shows, and what can be changed there. */
export default function useProfileData() {
  // Known since the app has started, so the page never waits for its first lines.
  const user = useAuthStore((state) => state.user)
  // Not from the store: until the answer is there, it may be the one of somebody who has logged out.
  const [subscription, setSubscription] = useState(null)
  const [plays, setPlays] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadPlays = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setPlays(unwrapCollection(await getHistory(), ['history']).map(toPlay))
    } catch (loadError) {
      setError(problemOf(loadError, 'Your last songs did not load.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPlays()
    // Only what changed meanwhile: the page is complete without it.
    void refreshUser()
    useSubscriptionStore.getState().loadSubscriptionStatus()
      .then(({ subscriptionData }) => setSubscription(subscriptionData?.subscription || null))
      .catch(() => {})
  }, [loadPlays])

  return { user, subscription, plays, loading, error, reload: loadPlays, saveProfile, savePicture, savePassword, askForArtistAccess }
}
