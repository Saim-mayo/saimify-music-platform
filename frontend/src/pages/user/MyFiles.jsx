import { useEffect, useRef } from 'react'
import { Icon } from '@/components/ui'
import { useAuthStore, useLocalSongsStore } from '@/store'
import { dispatchErrorToast, showToast } from '@/utils/toast'

const count = (number) => `${number} ${number === 1 ? 'song' : 'songs'}`

const tell = ({ added, twice, refused, failed, isFull }) => {
  const parts = [
    added && `${count(added)} added.`,
    twice && `${count(twice)} ${twice === 1 ? 'was' : 'were'} here already.`,
    refused && `${refused} ${refused === 1 ? 'file is' : 'files are'} not music.`,
    // The file is gone since it was chosen, an iPhone was away and has to open its storage anew, or it is a private window.
    failed && `${count(failed)} could not be added. Close Saimify and try again. A private window keeps no files.`,
    isFull && 'There is no room for more on this device.',
  ]
  showToast({ message: parts.filter(Boolean).join(' '), tone: added && !failed && !isFull ? 'success' : 'error' })
}

// Safari, and every browser on an iPhone, deletes what a page stores after seven days without a visit. The app on the Home
// Screen is the exception, with a storage of its own: https://webkit.org/tracking-prevention/
const isApp = () => navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches
const forgetsInAWeek = () => navigator.vendor.startsWith('Apple') && !isApp()
const isIPhone = () => 'standalone' in navigator // a word that Safari on a Mac does not know

/** Reads the songs of this device and says where they are. */
export default function MyFiles() {
  const error = useLocalSongsStore((state) => state.error)
  const { _id: userId, isDemo } = useAuthStore((state) => state.user) || {}

  useEffect(() => { useLocalSongsStore.getState().load() }, [userId])

  if (error) return <p className="error-banner" role="alert">{error}</p>
  return (
    <p className="note">
      Only on this device, never uploaded. They are gone when {isDemo ? 'the demo ends, or when ' : ''}you clear the data of your browser.
      {!isDemo && forgetsInAWeek() && ' This browser also deletes them after 7 days without a visit.'}
      {!isDemo && forgetsInAWeek() && isIPhone() && ' Saimify on your Home Screen keeps the files that you add there.'}
    </p>
  )
}

/** The key that opens the files of the phone. */
export function AddFiles({ className }) {
  const isAdding = useLocalSongsStore((state) => state.isAdding)
  const field = useRef(null)

  const choose = async (event) => {
    const files = [...event.target.files]
    event.target.value = '' // the same file can be chosen again
    const result = files.length && await useLocalSongsStore.getState().add(files)
    if (result) tell(result)
  }

  return (
    <>
      <button type="button" className={className} onClick={() => field.current.click()} disabled={isAdding}>{isAdding ? 'Adding…' : 'Add files'}</button>
      <input ref={field} hidden type="file" multiple accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus" onChange={choose} aria-label="Songs from this device" />
    </>
  )
}

export function FileMenu({ song, leave }) {
  const remove = async () => {
    leave()
    try {
      await useLocalSongsStore.getState().remove(song)
      showToast({ message: 'Removed from Saimify. The file on your device stays.', tone: 'success' })
    } catch {
      dispatchErrorToast(null, 'The song was not removed. Try again.')
    }
  }

  return <button type="button" className="menu-item is-danger" onClick={remove}><Icon name="trash" size={22} /><span>Remove from My files</span></button>
}
