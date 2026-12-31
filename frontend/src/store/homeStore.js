import { create } from 'zustand'
import { getAllAlbums, getApiErrorMessage, getHistory, getSongsFrom, unwrapCollection } from '@/api'
import { onUserChange, useAuthStore } from './authStore'

const readHistory = (data) => unwrapCollection(data, ['history']).map((entry) => entry?.song || entry)
const readSongs = (data) => unwrapCollection(data, ['songs'])

const LISTS = {
  popular: { ask: () => getSongsFrom('youtube', 100), read: readSongs, problem: 'Unable to load songs right now.' },
  history: { ask: getHistory, read: readHistory, problem: 'Unable to load your recent listens.' },
  // Without these two Home is complete, so they have no error text.
  own: { ask: () => getSongsFrom('upload', 30), read: readSongs },
  albums: { ask: () => getAllAlbums(1, 8), read: (data) => unwrapCollection(data, ['albums']) },
}

const getUserId = () => useAuthStore.getState().user?._id

/**
 * What stands on Home. It stays here while other pages are open: whoever comes back sees it at
 * once, and the news arrive a moment later.
 */
export const useHomeStore = create((set, get) => ({
  popular: [],
  history: [],
  own: [],
  albums: [],
  errors: {},
  isLoading: true,

  async load() {
    const userId = getUserId()
    const names = Object.keys(LISTS)
    set({ isLoading: true })
    const answers = await Promise.allSettled(names.map((name) => LISTS[name].ask()))
    if (getUserId() !== userId) return

    const news = { errors: {}, isLoading: false }
    answers.forEach(({ value, reason }, i) => {
      const { read, problem } = LISTS[names[i]]
      if (!reason) news[names[i]] = read(value)
      // An old list stays on the page, and then nobody has to hear of the problem.
      else if (problem && !get()[names[i]].length) news.errors[names[i]] = getApiErrorMessage(reason, problem)
    })
    set(news)
  },

  async refreshHistory() {
    const userId = getUserId()
    const data = await getHistory()
    if (getUserId() === userId) set({ history: readHistory(data) })
  },
}))

// Another user has another Home.
onUserChange(() => useHomeStore.setState(useHomeStore.getInitialState(), true))
