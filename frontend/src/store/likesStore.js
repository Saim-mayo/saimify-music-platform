import { create } from 'zustand'
import { getMyLikedSongs, likeSong, unlikeSong, unwrapCollection } from '@/api'
import { getTrackId } from '@/domain/media'
import { showToast } from '@/utils/toast'
import { onUserChange, useAuthStore } from './authStore'

let loading = null
// What was tapped while the list was on its way is newer than the list.
const tapped = new Map()
// The last request of a song. The next one waits for it: two quick taps could arrive in the wrong order.
const requests = new Map()
// What the server has. After quick taps that all failed the heart goes back to this, not to the tap before.
const saved = new Map()

const getUserId = () => useAuthStore.getState().user?._id

const withTaps = (ids) => {
  tapped.forEach((isLiked, id) => (isLiked ? ids.add(id) : ids.delete(id)))
  return ids
}

/**
 * Which songs the user likes. It is asked once for the whole app and shared by all hearts:
 * before, every row of a list sent its own two requests.
 */
export const useLikesStore = create((set, get) => ({
  ids: new Set(),

  load() {
    const userId = getUserId()
    loading ??= getMyLikedSongs()
      .then((data) => {
        if (getUserId() !== userId) return
        set({ ids: withTaps(new Set(unwrapCollection(data, ['songs']).map(getTrackId).filter(Boolean))) })
      })
      .catch(() => { loading = null }) // the next heart asks again
    return loading
  },

  // A page has loaded liked songs. One of them can be new: liked on another device since the app was opened.
  learn(songs) {
    set({ ids: withTaps(new Set([...get().ids, ...songs.map(getTrackId)])) })
  },

  // The heart answers at once and goes back, with a message, when the server refuses.
  async toggle(songId) {
    const isLiked = get().ids.has(songId)
    const show = (liked) => {
      tapped.set(songId, liked)
      const ids = new Set(get().ids)
      if (liked) ids.add(songId)
      else ids.delete(songId)
      set({ ids })
    }

    if (!requests.has(songId)) saved.set(songId, isLiked)
    show(!isLiked)
    const send = () => (isLiked ? unlikeSong : likeSong)({ songId })
    const request = (requests.get(songId) ?? Promise.resolve()).then(send, send)
    requests.set(songId, request)
    try {
      await request
      saved.set(songId, !isLiked)
    } catch (error) {
      // 409: another window was faster, so it already is what the user wants.
      if (error?.response?.status === 409) saved.set(songId, !isLiked)
      // And a later tap has its own answer.
      if (error?.response?.status === 409 || requests.get(songId) !== request) return
      show(saved.get(songId))
      showToast({ message: 'Unable to update your like right now.', tone: 'error' })
    }
  },
}))

// Another user has other likes.
onUserChange(() => {
  loading = null
  tapped.clear()
  requests.clear()
  saved.clear()
  useLikesStore.setState({ ids: new Set() })
})
