import { useCallback } from 'react'
import { downloadSong, getSongsByArtist } from '@/api'

export default function useUserActions() {
  return {
    downloadSong: useCallback((songId) => downloadSong(songId), []),
    getSongsByArtist: useCallback((artistId) => getSongsByArtist(artistId), []),
  }
}
