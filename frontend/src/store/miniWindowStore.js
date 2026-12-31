// The small player window that stays above all other windows of a laptop ("Document Picture-in-Picture").
// Chrome, Edge and Firefox on a computer can do it, a phone and Safari cannot.
// Only for songs of our own: a video of YouTube must be seen in the page while it plays.
import { create } from 'zustand'
import { useAuthStore } from './authStore'
import { usePlayerStore } from './playerStore'
import { isYouTubeUrl } from './youtubeMedia'

// For the first time. Later the browser takes the size and the place of the last time.
const SIZE = { width: 340, height: 128 }

// True from the click on, because the browser needs a moment to open the window.
let isWanted = false

/** Can this song have the small window, in this browser? */
export const canOpenMiniWindow = (track) => Boolean(window.documentPictureInPicture && track) && !isYouTubeUrl(track.streamUrl)

// The styles of the page, word for word. document.styleSheets has the rules too, but there a browser loses
// "font: var(--x)" when a font-weight follows it.
// The files come from the cache: the server needs time, and it only has those of the newest version.
const readStyles = async () => {
  const ours = [...document.styleSheets].filter(({ href }) => !href || href.startsWith(window.location.origin))
  const texts = await Promise.all(ours.map(async ({ href, ownerNode }) => (
    href ? (await fetch(href, { cache: 'force-cache' })).text() : ownerNode.textContent
  )))
  return texts.join('\n')
}

export const useMiniWindowStore = create((set, get) => ({
  target: null,

  async open() {
    if (isWanted || !canOpenMiniWindow(usePlayerStore.getState().currentTrack)) return
    isWanted = true
    // The window comes first, nothing may be awaited before it: the browser only allows it in the moment
    // of a click, or while it calls "enterpictureinpicture" itself.
    const opening = window.documentPictureInPicture.requestWindow(SIZE)
    try {
      const [target, styles] = await Promise.all([opening, readStyles()])
      const style = document.createElement('style')
      style.textContent = styles
      target.document.head.append(style)
      target.addEventListener('pagehide', () => {
        if (get().target === target) get().close()
      })
      set({ target })
      // The song, the user or the window itself went away meanwhile.
      if (!isWanted || target.closed) get().close()
    } catch {
      // The browser said no, or there are no styles for the window. The song plays on in the page, so this
      // is no error for the user.
      isWanted = false
      opening.then((target) => target.close(), () => {})
    }
  },

  close() {
    const { target } = get()
    isWanted = false
    set({ target: null })
    target?.close()
  },
}))

// The next song is a video, or the player was closed.
usePlayerStore.subscribe(({ currentTrack }) => {
  if (isWanted && !canOpenMiniWindow(currentTrack)) useMiniWindowStore.getState().close()
})

useAuthStore.subscribe((now, before) => {
  if (now.user?._id !== before.user?._id) useMiniWindowStore.getState().close()
})
