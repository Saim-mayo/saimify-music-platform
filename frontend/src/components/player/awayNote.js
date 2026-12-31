import { youtubeMedia } from '@/store/youtubeMedia'
import { showToast } from '@/utils/toast'

const TOLD = 'saimify-away-note'

/**
 * Somebody comes back to a video that was silent meanwhile, and may think that the app is broken.
 * So it says why, once on each device. Returns a function that ends it.
 */
export const startAwayNote = () => {
  const tell = () => {
    try {
      if (window.localStorage.getItem(TOLD)) return
      window.localStorage.setItem(TOLD, 'yes')
    } catch {
      return
    }
    showToast({ message: 'Songs from YouTube pause when you leave Saimify: a rule of YouTube. All others keep playing.' })
  }

  youtubeMedia.addEventListener('returned', tell)
  return () => youtubeMedia.removeEventListener('returned', tell)
}
