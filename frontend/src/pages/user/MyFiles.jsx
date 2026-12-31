import { useEffect, useRef } from 'react'
import { Icon } from '@/components/ui'
import { useLocalSongsStore } from '@/store'
import { dispatchErrorToast, showToast } from '@/utils/toast'

const count = (number) => `${number} ${number === 1 ? 'song' : 'songs'}`

const tell = ({ added, twice, refused, isFull }) => {
  const parts = [
    added && `${count(added)} added.`,
    twice && `${count(twice)} ${twice === 1 ? 'was' : 'were'} here already.`,
    refused && `${refused} ${refused === 1 ? 'file is' : 'files are'} not music.`,
    isFull && 'There is no room for more on this device.',
  ]
  showToast({ message: parts.filter(Boolean).join(' '), tone: added && !isFull ? 'success' : 'error' })
}

/** Reads the songs of this device and says where they are. */
export default function MyFiles() {
  const error = useLocalSongsStore((state) => state.error)

  useEffect(() => { useLocalSongsStore.getState().load() }, [])

  return error
    ? <p className="error-banner" role="alert">{error}</p>
    : <p className="note">Only on this device, never uploaded. If you clear the data of your browser, they are gone.</p>
}

/** The key that opens the files of the phone. */
export function AddFiles({ className }) {
  const isAdding = useLocalSongsStore((state) => state.isAdding)
  const field = useRef(null)

  const choose = async (event) => {
    const files = [...event.target.files]
    event.target.value = '' // the same file can be chosen again
    if (files.length) tell(await useLocalSongsStore.getState().add(files))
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
    } catch (error) {
      dispatchErrorToast(error, 'The song was not removed. Try again.')
    }
  }

  return <button type="button" className="menu-item is-danger" onClick={remove}><Icon name="trash" size={22} /><span>Remove from My files</span></button>
}
