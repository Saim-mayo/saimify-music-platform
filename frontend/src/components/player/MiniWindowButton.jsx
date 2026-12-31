import { Icon } from '@/components/ui'
import { usePlayerStore } from '@/store'
import { canOpenMiniWindow, useMiniWindowStore } from '@/store/miniWindowStore'

/** Opens the small window, or closes it. A phone, Safari and a video of YouTube have no such button. */
export default function MiniWindowButton() {
  const isUseful = usePlayerStore((state) => canOpenMiniWindow(state.currentTrack))
  const isOpen = useMiniWindowStore((state) => Boolean(state.target))
  const { open, close } = useMiniWindowStore.getState()
  if (!isUseful) return null

  const press = (event) => {
    if (event.detail > 1) return // the second click of a double click, it would close the window again
    if (isOpen) close()
    else open()
  }

  return (
    <button type="button" className={`btn btn-ghost btn-compact${isOpen ? ' is-on' : ''}`} onClick={press} aria-pressed={isOpen}>
      <Icon name="window" size={18} />
      Small window
    </button>
  )
}
