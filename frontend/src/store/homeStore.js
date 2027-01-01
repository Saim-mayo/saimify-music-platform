import { create } from 'zustand'
import { getAllAlbums, getApiErrorMessage, getHistory, getSongsFrom, unwrapCollection } from '@/api'
import { onUserChange, useAuthStore } from './authStore'

const readHistory = (data) => unwrapCollection(data, ['history']).map((entry) => entry?.song || entry)
const readSongs = (data) => unwrapCollection(data, ['songs'])

// Home looks through all songs, so that every one stands in one place.
const LISTS = {
  popular: { ask: () => getSongsFrom('youtube', 1000), read: readSongs, problem: 'Unable to load songs right now.' },
  history: { ask: getHistory, read: readHistory, problem: 'Unable to load your recent listens.' },
  // Without these two Home is complete, so they have no error text.
  own: { ask: () => getSongsFrom('upload', 100), read: readSongs },
  albums: { ask: () => getAllAlbums(1, 12), read: (data) => unwrapCollection(data, ['albums']) },
}

const getUserId = () => useAuthStore.getState().user?._id

// Every visit and every play asks for the history, and the answers can come in another order than the questions. Then
// the older list does not replace the newer one.
let asked = 0
let answered = 0

const isSameList = (one, other) => one.length === other.length && one.every(({ _id }, i) => _id === other[i]._id)

/**
 * What stands on Home. It stays here while other pages are open: whoever comes back sees it at
 * once, and the news arrive a moment later.
 */
export const useHomeStore = create((set, get) => ({
  popular: [],
  history: [],
  // What the page is put together from. New songs come into it at once. A new number of plays or a song that has just
  // been heard waits for the next visit: nothing may move away from under the finger.
  shown: { songs: [], heard: [] },
  own: [],
  albums: [],
  // The kind of songs that was tapped. Before the first tap it is the first one.
  kind: '',
  errors: {},
  isLoading: true,
  isOpen: false,

  open() {
    set({ isOpen: true })
    return get().load()
  },

  leave() {
    set({ isOpen: false })
    get().settle()
  },

  settle() {
    set(({ popular, history }) => ({ shown: { songs: popular, heard: history } }))
  },

  async load() {
    const userId = getUserId()
    const names = Object.keys(LISTS)
    asked += 1
    const turn = asked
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
    // A song was played meanwhile, and refreshHistory() has brought the newer list already.
    if (turn < answered) delete news.history
    else if (news.history) answered = turn
    const wasBroken = Object.keys(get().errors).length > 0
    set(news)
    const { isOpen, popular, shown, settle } = get()
    const isFirst = !shown.songs.length && !shown.heard.length
    if (!isOpen || isFirst || wasBroken || !isSameList(popular, shown.songs)) settle()
  },

  async refreshHistory() {
    const userId = getUserId()
    asked += 1
    const turn = asked
    const data = await getHistory()
    if (getUserId() !== userId || turn < answered) return
    answered = turn
    set({ history: readHistory(data) })
    if (!get().isOpen) get().settle()
  },
}))

// A song was played, on whatever page.
window.addEventListener('history:refresh', () => { useHomeStore.getState().refreshHistory().catch(() => {}) })

// Another user has another Home.
onUserChange(() => useHomeStore.setState(useHomeStore.getInitialState(), true))
