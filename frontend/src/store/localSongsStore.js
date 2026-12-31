import { create } from 'zustand'
import { useAuthStore } from './authStore'
import { deleteFile, readFiles, storeFile } from './localFiles'
import { usePlayerStore } from './playerStore'

const ENDING = /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i
const isAudio = ({ name, type }) => type.startsWith('audio/') || ENDING.test(name)

// Every demo is a new user. With an id for each, the files of the last demo would fill the phone and nobody could delete them.
const getOwner = () => {
  const { user } = useAuthStore.getState()
  return user?.isDemo ? 'demo' : user?._id || ''
}

/** "Atif_Aslam - Aadat.mp3" is the song Aadat by Atif Aslam. */
export const readName = (fileName) => {
  const name = fileName.replace(ENDING, '').replaceAll('_', ' ').trim()
  const [artist, ...title] = name.split(' - ')
  return title.length ? { title: title.join(' - ').trim(), artistName: artist.trim() } : { title: name, artistName: 'Your file' }
}

const toSong = ({ id, name, size, file }) => ({
  _id: `local:${id}`,
  source: 'local',
  ...readName(name),
  file: { id, name, size },
  fileUrl: URL.createObjectURL(file),
})

/** The songs from the device of the user. undefined until they are read. */
export const useLocalSongsStore = create((set, get) => ({
  owner: '',
  songs: undefined,
  isAdding: false,
  error: '',

  async load() {
    const owner = getOwner()
    if (owner === get().owner) return
    get().songs?.forEach(({ fileUrl }) => URL.revokeObjectURL(fileUrl))
    set({ owner, songs: undefined, error: '' })
    try {
      const files = await readFiles(owner)
      if (get().owner === owner) set({ songs: files.map(toSong).reverse() })
    } catch {
      // owner '' lets the next visit try again.
      if (get().owner === owner) set({ owner: '', songs: [], error: 'This browser does not let Saimify keep files. A private window can be the reason.' })
    }
  },

  /** Stores one file after the other, so a full phone keeps those that had room. */
  async add(files) {
    const owner = getOwner()
    const result = { added: 0, twice: 0, refused: 0, isFull: false }
    set({ isAdding: true })
    // Without this a browser that needs room may delete the files.
    await navigator.storage?.persist?.().catch(() => {})

    for (const file of files) {
      const isThere = get().songs?.some((song) => song.file.name === file.name && song.file.size === file.size)
      if (!isAudio(file)) result.refused += 1
      else if (isThere) result.twice += 1
      else {
        try {
          const id = await storeFile(owner, file)
          result.added += 1
          if (get().owner === owner) set({ songs: [toSong({ id, name: file.name, size: file.size, file }), ...(get().songs || [])] })
        } catch {
          result.isFull = true
          break
        }
      }
    }
    set({ isAdding: false })
    return result
  },

  async remove(song) {
    await deleteFile(song.file.id)
    set({ songs: get().songs?.filter(({ _id }) => _id !== song._id) })
    await usePlayerStore.getState().removeFromQueue(song._id)
    URL.revokeObjectURL(song.fileUrl)
  },
}))
