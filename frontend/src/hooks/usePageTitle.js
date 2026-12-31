import { useEffect } from 'react'
import { getArtistName } from '@/domain/media'
import { usePlayerStore } from '@/store'
import { getPageName } from '@/utils/navigation'

const nameOfSong = ({ title, ...song }) => `${title} - ${getArtistName(song)}`

/** The tab of the browser shows the song that plays, and without one the name of the page. */
export default function usePageTitle(pathname) {
  const song = usePlayerStore(({ currentTrack, isPlaying }) => (currentTrack && isPlaying ? nameOfSong(currentTrack) : ''))

  useEffect(() => {
    document.title = song || [getPageName(pathname), 'Saimify'].filter(Boolean).join(' - ')
  }, [song, pathname])
}
