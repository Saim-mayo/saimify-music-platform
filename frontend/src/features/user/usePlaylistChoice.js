import { useCallback, useEffect, useRef, useState } from 'react'
import { addSongToPlaylist, createPlaylist, getApiErrorMessage, getUserPlaylists, removeSongFromPlaylist, unwrapCollection, unwrapEntity } from '@/api'
import { getTrackId } from '@/domain/media'
import { onUserChange } from '@/store/authStore'

const MOST = 50

// The lists from the last time. They stand there at once, so the sheet does not grow under the finger.
// After a change on another page they are wrong: a deleted playlist, or a song that is not in it any more.
let known = []
const forget = () => { known = [] }
onUserChange(forget)
window.addEventListener('library:refresh', forget)

/** The playlists of the user, and which of them have the song. */
export default function usePlaylistChoice(songId) {
  const [playlists, setPlaylists] = useState(known)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  // What was changed here while the lists were on their way is newer than the answer.
  const changed = useRef(new Set())

  useEffect(() => {
    let isOld = false
    const keepChanges = (answer) => (shown) => {
      const newer = shown.filter(({ _id }) => changed.current.has(_id))
      const others = answer.filter(({ _id }) => !changed.current.has(_id))
      return [...newer, ...others]
    }
    getUserPlaylists(1, MOST)
      .then((data) => { if (!isOld) setPlaylists(keepChanges(unwrapCollection(data, ['playlists']))) })
      .catch((requestError) => { if (!isOld) setError(getApiErrorMessage(requestError, 'Unable to load your playlists.')) })
      .finally(() => { if (!isOld) setLoading(false) })
    return () => { isOld = true }
  }, [])

  useEffect(() => { known = playlists }, [playlists])

  const hasSong = useCallback((playlist) => (playlist.songs || []).some((song) => getTrackId(song) === songId), [songId])

  const change = async (id, request, fallback) => {
    setBusyId(id)
    setError('')
    try {
      return unwrapEntity(await request(), ['playlist'])
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, fallback))
      return null
    } finally {
      setBusyId('')
    }
  }

  // One tap puts the song in, the next one takes it out again.
  const toggle = async (playlist) => {
    const send = hasSong(playlist) ? removeSongFromPlaylist : addSongToPlaylist
    const answer = await change(playlist._id, () => send({ playlistId: playlist._id, songId }), 'Unable to change this playlist.')
    if (!answer) return
    changed.current.add(playlist._id)
    setPlaylists((all) => all.map((one) => (one._id === playlist._id ? answer : one)))
  }

  const createWithSong = async (title) => {
    const created = await change('new', () => createPlaylist({ title }), 'Unable to create this playlist.')
    if (!created) return false
    changed.current.add(created._id)
    setPlaylists((all) => [created, ...all])
    await toggle(created)
    return true
  }

  return { playlists, loading, busyId, error, hasSong, toggle, createWithSong }
}
