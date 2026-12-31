import { useEffect, useRef, useState } from 'react'
import { deletePlaylist, getMyLikedSongs, getPlaylistById, removeSongFromPlaylist, unwrapCollection, unwrapEntity, updatePlaylist } from '@/api'
import { getTrackId } from '@/domain/media'
import { useLikesStore } from '@/store'

const LOADING = { playlist: null, loading: true, error: '' }

// There is no such playlist, or it is the private one of somebody else. To ask again would not help.
const isMissing = (error) => [400, 403, 404].includes(error.response?.status)

const sayProblem = (error) => {
  if (isMissing(error)) return ''
  return error.response?.status === 401 ? 'Your login has ended. Please log in again.' : 'This playlist did not load. Check your connection.'
}

const loadPlaylist = async (playlistId) => {
  if (playlistId !== 'liked') return unwrapEntity(await getPlaylistById(playlistId), ['playlist'])

  // The server sends the oldest like first, the library shows the newest on top.
  const songs = [...unwrapCollection(await getMyLikedSongs(), ['songs'])].reverse()
  useLikesStore.getState().learn(songs)
  return { _id: 'liked', title: 'Liked songs', songs }
}

// Runs a change and returns the words for what went wrong, or '' when it worked.
// known: what an answer means here, by its status.
const attempt = async (change, fallback, known = {}) => {
  try {
    await change()
    return ''
  } catch ({ response }) {
    return known[response?.status] ?? (response?.data?.message || `${fallback} Check your connection.`)
  }
}

// A menu can still be open, even the one of a row that has to go. The page changes when it has closed.
const afterMenu = (change) => {
  const menu = document.querySelector('dialog[open]')
  if (menu) menu.addEventListener('close', change, { once: true })
  else change()
}

/**
 * A playlist with its songs, and what its owner can change. The id "liked" gives the liked songs.
 * No playlist and no error means that it does not exist.
 */
export function usePlaylistData(playlistId) {
  const [data, setData] = useState(LOADING)
  const [tries, setTries] = useState(0)
  // The address of a new cover on this device. The browser keeps the picture until it is told to let it go.
  const newCover = useRef('')
  useEffect(() => () => URL.revokeObjectURL(newCover.current), [])

  useEffect(() => {
    let isOld = false
    const show = (part) => { if (!isOld) setData({ ...LOADING, loading: false, ...part }) }

    setData(LOADING)
    loadPlaylist(playlistId)
      .then((playlist) => show({ playlist }))
      .catch((error) => show({ error: sayProblem(error) }))
    return () => { isOld = true }
  }, [playlistId, tries])

  // The menu of any song, also the one in the player, can put a song in here or take it out.
  const ownRequests = useRef(0)
  useEffect(() => {
    let isOld = false
    let isWaiting = false
    const follow = ({ detail }) => {
      // What this page changes itself is on the screen already.
      if (isWaiting || ownRequests.current || detail?.playlistId !== playlistId) return
      isWaiting = true
      afterMenu(async () => {
        isWaiting = false
        const fresh = await loadPlaylist(playlistId).catch(() => null) // then the old list stays
        if (!fresh || isOld) return
        setData((old) => {
          const songs = old.playlist?.songs || []
          // A song that has lost its heart stays on the page of the liked songs, so a mistake can be taken back.
          const isNew = (song) => !songs.some((one) => getTrackId(one) === getTrackId(song))
          return { loading: false, error: '', playlist: playlistId === 'liked' ? { ...fresh, songs: [...fresh.songs.filter(isNew), ...songs] } : fresh }
        })
      })
    }
    window.addEventListener('library:refresh', follow)
    return () => { isOld = true; window.removeEventListener('library:refresh', follow) }
  }, [playlistId])

  const send = async (...request) => {
    ownRequests.current += 1
    const problem = await attempt(...request)
    ownRequests.current -= 1
    return problem
  }

  // The playlist in an answer is not used: its owner is only an id there, without a name.
  const update = (change) => setData((old) => ({ ...old, playlist: { ...old.playlist, ...change(old.playlist) } }))

  const rename = async (title) => {
    const problem = await send(() => updatePlaylist({ playlistId, title }), 'The name was not saved.', { 409: 'You already have a playlist with this name.' })
    if (!problem) update(() => ({ title }))
    return problem
  }

  // The new cover is seen at once, because the upload can take a while.
  const changeCover = async (cover) => {
    const before = data.playlist.coverUrl
    newCover.current = URL.createObjectURL(cover)
    update(() => ({ coverUrl: newCover.current }))
    const problem = await send(() => updatePlaylist({ playlistId, cover }), 'The cover was not saved.')
    if (problem) update(() => ({ coverUrl: before }))
    return problem
  }

  // The song goes at once. When the server refuses, it comes back to its place.
  const removeSong = async (song) => {
    const songId = getTrackId(song)
    const place = data.playlist.songs.findIndex((one) => getTrackId(one) === songId)
    update(({ songs }) => ({ songs: songs.filter((one) => getTrackId(one) !== songId) }))
    // 409: it is out already, another window was faster.
    const problem = await send(() => removeSongFromPlaylist({ playlistId, songId }), 'The song was not removed.', { 409: '' })
    if (problem) update(({ songs }) => ({ songs: [...songs.slice(0, place), song, ...songs.slice(place)] }))
    return problem
  }

  // 404: it is gone already, for example deleted in the library in another window.
  const removePlaylist = () => send(() => deletePlaylist(playlistId), 'The playlist was not deleted.', { 404: '' })

  return { ...data, retry: () => setTries((count) => count + 1), rename, changeCover, removeSong, removePlaylist }
}

export default usePlaylistData
