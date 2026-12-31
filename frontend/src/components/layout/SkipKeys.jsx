import { usePlayerStore } from '@/store'
import { focusPage } from '@/utils/keepFocus'

const focusPlayer = () => document.querySelector('.stage .key--play')?.focus()

/** The first stop of the Tab key: past the navigation, or straight to the song that plays. Nobody else sees them. */
export default function SkipKeys() {
  const isStageOpen = usePlayerStore((state) => state.isStageOpen && Boolean(state.currentTrack))

  return (
    <>
      <button type="button" className="btn btn-primary skip-key" onClick={focusPage}>Skip to the page</button>
      {isStageOpen ? <button type="button" className="btn btn-primary skip-key" onClick={focusPlayer}>Skip to the player</button> : null}
    </>
  )
}
