import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '@/api'
import { pagination } from '@/config/pagination'
import { runtime } from '@/config/runtime'
import useDebouncedValue from '@/hooks/useDebouncedValue'
import { useAuthStore } from '@/store'
import { dispatchErrorToast, showToast } from '@/utils/toast'

const NO_PAGES = { totalItems: 0, currentPage: 1, totalPages: 1 }
const CATALOG = {
  songs: { load: api.getAdminSongs, remove: api.deleteSongAdmin },
  albums: { load: api.getAdminAlbums, remove: api.deleteAlbumAdmin },
  playlists: { load: api.getAdminPlaylists, remove: api.deletePlaylistAdmin },
}

// A visitor of the demo may press every button. The screen changes, but nothing is sent.
const isDemo = () => Boolean(useAuthStore.getState().user?.isDemo)

const send = async (request) => {
  if (isDemo()) showToast({ message: 'Demo: this is only on your screen, nothing is saved.' })
  else await request()
}

// Two quick taps on one button are one answer. The second one would only come back with an error.
const busy = new Set()
const once = async (id, work) => {
  if (busy.has(id)) return
  busy.add(id)
  try {
    await work()
  } finally {
    busy.delete(id)
  }
}

/** One page of a list. name: where the list stands in the answer. filter: what the admin looks for. */
function useAdminList({ load, name, filter = {}, limit = pagination.adminPageSize, problem }) {
  const filterKey = useDebouncedValue(JSON.stringify(filter), runtime.searchDebounceMs)
  const [items, setItems] = useState([])
  const [place, setPlace] = useState({ filterKey, page: pagination.firstPage })
  const [pages, setPages] = useState(NO_PAGES)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const lastRequest = useRef(0)

  // Another search starts at its first page.
  const page = place.filterKey === filterKey ? place.page : pagination.firstPage
  const setPage = (next) => setPlace({ filterKey, page: next })

  const reload = useCallback(async () => {
    lastRequest.current += 1
    const request = lastRequest.current
    const isOld = () => request !== lastRequest.current // a slow answer must not replace a newer one
    setLoading(true)
    setError('')
    try {
      const answer = await load({ page, limit, ...JSON.parse(filterKey) })
      if (isOld()) return
      // The last entry of the last page is gone, and the page with it.
      const last = Math.max(pagination.firstPage, answer?.pagination?.totalPages || 0)
      if (page > last) {
        setPlace({ filterKey, page: last })
        return
      }
      setItems(answer?.[name] || [])
      setPages(answer?.pagination || { ...NO_PAGES, currentPage: page })
    } catch (requestError) {
      if (!isOld()) setError(api.getApiErrorMessage(requestError, problem))
    } finally {
      if (!isOld()) setLoading(false)
    }
  }, [filterKey, limit, load, name, page, problem])

  // An answer can come when the admin is on another page already. Then that page is asked for again.
  const newest = useRef(reload)
  useEffect(() => {
    newest.current = reload
    void reload()
  }, [reload])

  const change = (id, changes) => setItems((now) => now.map((item) => (item._id === id ? { ...item, ...changes } : item)))

  // The server still has everything of the demo, so there it only goes from the screen.
  const takeAway = async (id, request) => {
    await send(request)
    if (!isDemo()) {
      await newest.current()
      return
    }
    setItems((now) => now.filter((item) => item._id !== id))
    setPages((now) => ({ ...now, totalItems: now.totalItems - 1 }))
  }

  return { items, page, setPage, loading, error, pagination: pages, reload, change, takeAway }
}

export function useAdminUsers({ search, role, status }) {
  const { change, ...list } = useAdminList({
    load: api.getUsers,
    name: 'users',
    filter: { search, role, isBanned: status },
    problem: 'Unable to load the users.',
  })

  const toggleBan = ({ _id, isBanned }) => once(_id, async () => {
    try {
      await send(() => (isBanned ? api.unbanUser(_id) : api.banUser(_id)))
      change(_id, { isBanned: !isBanned })
    } catch (error) {
      dispatchErrorToast(error, `Unable to ${isBanned ? 'unban' : 'ban'} this account right now.`)
    }
  })

  const cancelSubscription = ({ _id, subscription }) => once(_id, async () => {
    try {
      await send(() => api.cancelUserSubscription(_id))
      change(_id, { subscription: { ...subscription, status: 'canceled' } })
    } catch (error) {
      dispatchErrorToast(error, 'Unable to cancel this subscription right now.')
    }
  })

  return { ...list, toggleBan, cancelSubscription }
}

export function useAdminArtists() {
  const { takeAway, ...list } = useAdminList({
    load: api.getPendingArtists,
    name: 'artists',
    problem: 'Unable to load the artist requests.',
  })

  const decideArtist = (id, isApproved) => once(id, async () => {
    try {
      await takeAway(id, () => (isApproved ? api.approveArtist(id) : api.rejectArtist(id)))
    } catch (error) {
      dispatchErrorToast(error, 'Unable to save your answer right now.')
    }
  })

  return { ...list, decideArtist }
}

/** resource: "songs", "albums" or "playlists". remove() throws when it does not work. */
export function useAdminCatalog(resource, search) {
  const { load, remove } = CATALOG[resource]
  const { takeAway, ...list } = useAdminList({ load, name: resource, filter: { search }, problem: `Unable to load the ${resource}.` })

  return { ...list, remove: (id) => takeAway(id, () => remove(id)) }
}

export function useAdminAuditLog() {
  return useAdminList({ load: api.getAuditLog, name: 'logs', limit: pagination.adminAuditPageSize, problem: 'Unable to load the last actions.' })
}

export function useAdminPayments() {
  return useAdminList({ load: api.getAdminPayments, name: 'payments', problem: 'Unable to load the payments.' })
}

export function useAdminSubscriptions() {
  return useAdminList({ load: api.getPlans, name: 'plans', problem: 'Unable to load the plans.' })
}
