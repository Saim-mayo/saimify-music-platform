import { usePlayerStore } from '@/store'
import { dispatchErrorToast } from '@/utils/toast'

/** Stops the sound, forgets the queue and puts the player away. */
export const stopPlayback = async () => {
  const { closeVideo, clearPlaybackQueue } = usePlayerStore.getState()
  closeVideo()
  try {
    await clearPlaybackQueue()
  } catch (error) {
    dispatchErrorToast(error, 'Unable to stop playback right now.')
  }
}
