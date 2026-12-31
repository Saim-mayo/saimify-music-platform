import { useCallback, useEffect, useRef, useState } from 'react'
import { createPlaylist, deletePlaylist, getApiErrorMessage, getMyLikedSongs, getMySongs, getUserPlaylists, unwrapCollection, unwrapEntity } from '@/api'
import { useAuthStore, useLikesStore } from '@/store'

const PAGE_SIZE = 50

// The server sends 50 at a time, the library shows all of them.
const getAll = async (getPage, key) => {
  const first = await getPage(1, PAGE_SIZE)
  const count = first?.pagination?.totalPages || 1
  const others = await Promise.all(Array.from({ length: count - 1 }, (_, i) => getPage(i + 2, PAGE_SIZE)))
  return [first, ...others].flatMap((page) => unwrapCollection(page, [key]))
}

// Every list has the newest first.
const LISTS = {
  playlists: () => getAll(getUserPlaylists, 'playlists'),
  // The server sends the oldest like first.
  liked: async () => [...unwrapCollection(await getMyLikedSongs(), ['songs'])].reverse(),
  songs: () => getAll(getMySongs, 'songs').catch((error) => {
    // No artist any more, and the app does not know it yet.
    if (error?.response?.status === 403) return []
    throw error
  }),
}

// What has to be asked again after a change.
const CHANGED = { likes: ['liked'], playlists: ['playlists'] }

// The lists of the last visit: the way back from a playlist shows them at once and at their old
// place. A change makes them worthless.
let kept = { lists: {} }
window.addEventListener('library:refresh', () => { kept = { lists: {} } })

/**
 * The playlists, the liked songs and, for an artist, the own songs. A list is undefined until it
 * has arrived. A reload changes nothing on the screen before the new list is there.
 */
export default function useLibraryData({ isArtist }) {
  const userId = useAuthStore((state) => state.user?._id)
  const [lists, setLists] = useState(() => (kept.userId === userId ? kept.lists : {}))
  const [errors, setErrors] = useState({})
  const rounds = useRef({})

  useEffect(() => { kept = { userId, lists } }, [userId, lists])

  // Without names: all of them.
  const load = useCallback((names) => (
    Promise.all((names || ['playlists', 'liked', ...(isArtist ? ['songs'] : [])]).map(async (name) => {
      const round = (rounds.current[name] || 0) + 1
      rounds.current[name] = round
      // Two hearts in a row ask twice, and the first answer can be the last to arrive.
      const put = (set, value) => { if (round === rounds.current[name]) set((all) => ({ ...all, [name]: value })) }

      put(setErrors, '')
      try {
        const list = await LISTS[name]()
        if (name === 'liked') useLikesStore.getState().learn(list)
        put(setLists, list)
      } catch (error) {
        put(setErrors, getApiErrorMessage(error, 'Your library did not load. Check your connection.'))
      }
    }))
  ), [isArtist])

  useEffect(() => {
    load()
    const refresh = (event) => load(CHANGED[event.detail?.source])
    window.addEventListener('library:refresh', refresh)
    return () => window.removeEventListener('library:refresh', refresh)
  }, [load])

  // These two throw an error with a text for the screen.
  const create = async ({ title, cover }) => {
    try {
      return unwrapEntity(await createPlaylist({ title, cover }), ['playlist'])
    } catch (cause) {
      const text = cause?.response?.status === 409
        ? 'You already have a playlist with this name.'
        : getApiErrorMessage(cause, 'The playlist was not created. Check your connection.')
      throw new Error(text, { cause })
    }
  }

  const remove = async (playlistId) => {
    try {
      await deletePlaylist(playlistId)
    } catch (cause) {
      // 404: another window was faster, so it already is what the user wants.
      if (cause?.response?.status !== 404) throw new Error(getApiErrorMessage(cause, 'The playlist was not deleted. Check your connection.'), { cause })
    }
    setLists((all) => ({ ...all, playlists: all.playlists?.filter(({ _id }) => _id !== playlistId) }))
  }

  return {
    ...lists,
    error: Object.values(errors).find(Boolean) || '',
    reload: () => load(),
    createPlaylist: create,
    deletePlaylist: remove,
  }
}
