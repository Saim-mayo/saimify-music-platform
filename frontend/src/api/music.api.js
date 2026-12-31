import apiClient from './client'
import { pagination } from '@/config/pagination'

const emitHistoryRefresh = () => {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('history:refresh', { detail: { source: 'play' } }))
  }
}

export const getAllSongs = async (page = pagination.firstPage, limit = pagination.catalogPageSize) => {
  const { data } = await apiClient.get('/music/all-songs', { params: { page, limit } })
  return data
}

/** source: 'youtube' are the known songs, 'upload' are the files of our own artists. */
export const getSongsFrom = async (source, limit = pagination.catalogPageSize) => {
  const { data } = await apiClient.get('/music/all-songs', { params: { source, limit } })
  return data
}

export const getAllAlbums = async (page = pagination.firstPage, limit = pagination.catalogPageSize) => {
  const { data } = await apiClient.get('/music/all-albums', { params: { page, limit } })
  return data
}

export const getMySongs = async (page = pagination.firstPage, limit = pagination.contentPageSize) => {
  const { data } = await apiClient.get('/music/my-songs', { params: { page, limit } })
  return data
}

export const getMyAlbums = async (page = pagination.firstPage, limit = pagination.contentPageSize) => {
  const { data } = await apiClient.get('/music/my-albums', { params: { page, limit } })
  return data
}

export const getAlbumById = async (albumId) => {
  const { data } = await apiClient.get(`/music/albums/${albumId}`)
  return data
}

export const searchSongs = async (q, genre = null) => {
  const params = { q }
  if (genre) params.genre = genre
  const { data } = await apiClient.get('/music/search/songs', { params })
  return data
}

export const searchArtists = async (q) => {
  const { data } = await apiClient.get('/music/search/artists', { params: { q } })
  return data
}

// Counts one play and puts the song into the history. Only the player calls
// this, when the sound has started.
export const recordPlay = async (songId) => {
  const { data } = await apiClient.post(`/music/play/${songId}`)
  emitHistoryRefresh()
  return data
}

export const getHistory = async () => {
  const { data } = await apiClient.get('/music/history')
  return data
}

export const getSongsByArtist = async (artistId) => {
  const { data } = await apiClient.get(`/music/artist/${artistId}/songs`)
  return data
}

/** The server checks the plan and gives a link. The file comes from the CDN. */
export const downloadSong = async (songId) => {
  const { data } = await apiClient.get(`/music/download/${songId}`)
  const file = await fetch(data.url)
  if (!file.ok) throw new Error(`The file of the song answered with ${file.status}`)
  return file.blob()
}

export const uploadSong = async (formData, onUploadProgress) => {
  const { data } = await apiClient.post('/music/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress,
  })
  return data
}

export const createAlbum = async (payload) => {
  const { data } = await apiClient.post('/music/album', payload)
  return data
}

export const updateSong = async (songId, payload) => {
  const { data } = await apiClient.patch(`/music/${songId}`, payload, payload instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined)
  return data
}

export const deleteSong = async (songId) => {
  const { data } = await apiClient.delete(`/music/${songId}`)
  return data
}

export const updateAlbum = async (albumId, payload) => {
  const { data } = await apiClient.patch(`/music/albums/${albumId}`, payload, payload instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : undefined)
  return data
}

export const deleteAlbum = async (albumId) => {
  const { data } = await apiClient.delete(`/music/albums/${albumId}`)
  return data
}
