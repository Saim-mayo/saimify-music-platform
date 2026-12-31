import { useCallback, useEffect, useState } from 'react'
import { addSongToPlaylist, createPlaylist, getApiErrorMessage, getUserPlaylists, removeSongFromPlaylist, unwrapCollection, unwrapEntity } from '@/api'
import { getTrackId } from '@/domain/media'

const MOST = 50

/** The playlists of the user, and which of them have the song. */
export default function usePlaylistChoice(songId) {
  const [playlists, setPlaylists] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let isOld = false
    getUserPlaylists(1, MOST)
      .then((data) => { if (!isOld) setPlaylists(unwrapCollection(data, ['playlists'])) })
      .catch((requestError) => { if (!isOld) setError(getApiErrorMessage(requestError, 'Unable to load your playlists.')) })
      .finally(() => { if (!isOld) setLoading(false) })
    return () => { isOld = true }
  }, [])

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
    const changed = await change(playlist._id, () => send({ playlistId: playlist._id, songId }), 'Unable to change this playlist.')
    if (changed) setPlaylists((all) => all.map((one) => (one._id === playlist._id ? changed : one)))
  }

  const createWithSong = async (title) => {
    const created = await change('new', () => createPlaylist({ title }), 'Unable to create this playlist.')
    if (!created) return false
    setPlaylists((all) => [created, ...all])
    await toggle(created)
    return true
  }

  return { playlists, loading, busyId, error, hasSong, toggle, createWithSong }
}
