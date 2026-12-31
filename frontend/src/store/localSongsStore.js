import { create } from 'zustand'
import { onUserChange, useAuthStore } from './authStore'
import { deleteFile, readFiles, storeFile } from './localFiles'
import { onDeadFiles, usePlayerStore } from './playerStore'

const ENDING = /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i
const isAudio = ({ name, type }) => type.startsWith('audio/') || ENDING.test(name)

const getUser = () => useAuthStore.getState().user

// Nobody can open a demo again when it is over. So its files go too, and those of real accounts stay.
const deleteOldDemos = (files) => {
  const running = getUser()?._id
  for (const { id, owner, isDemo } of files) if (isDemo && owner !== running) deleteFile(id).catch(() => {})
}

/** "03 - Atif_Aslam - Aadat.mp3" is the song Aadat by Atif Aslam. The number is its place on the album. */
export const readName = (fileName) => {
  const name = fileName.replace(ENDING, '').replaceAll('_', ' ').trim().replace(/^\d{1,3}\s*[-.]\s+/, '')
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

  /** At each visit: another tab can have added a song. One that is known keeps its address, it may be playing. */
  async load() {
    const owner = getUser()?._id || ''
    if (owner !== get().owner) set({ owner, songs: undefined, error: '' })
    try {
      const files = await readFiles()
      deleteOldDemos(files)
      if (get().owner !== owner) return
      const known = new Map(get().songs?.map((song) => [song.file.id, song]))
      set({ songs: files.filter((file) => file.owner === owner).map((file) => known.get(file.id) || toSong(file)).reverse(), error: '' })
    } catch {
      if (get().owner === owner) set({ songs: get().songs || [], error: 'This browser does not let Saimify keep files. A private window can be the reason.' })
    }
  },

  /** Stores one file after the other, so a full phone keeps those that had room. Tells nothing when the user has left. */
  async add(files) {
    const { _id: owner, isDemo } = getUser()
    const isHere = () => getUser()?._id === owner
    const result = { added: 0, twice: 0, refused: 0, failed: 0, isFull: false }
    set({ isAdding: true })
    // Without this a browser that needs room may delete the files. Firefox asks its user first, nobody waits for that.
    navigator.storage?.persist?.().catch(() => {})
    // Nobody knows without it what is here already.
    await get().load()

    for (const file of files) {
      if (!isHere()) break
      const isThere = get().songs?.some((song) => song.file.name === file.name && song.file.size === file.size)
      if (!isAudio(file)) result.refused += 1
      else if (isThere) result.twice += 1
      else if (!file.size) result.failed += 1 // deleted since it was chosen
      else {
        try {
          const stored = await storeFile({ owner, isDemo, name: file.name, size: file.size, file })
          result.added += 1
          // A visit in between may have read it already.
          const songs = get().songs || []
          if (isHere() && !songs.some((song) => song.file.id === stored.id)) set({ songs: [toSong(stored), ...songs] })
        } catch (error) {
          result.isFull = error?.name === 'QuotaExceededError'
          if (result.isFull) break
          result.failed += 1
        }
      }
    }
    set({ isAdding: false })
    return isHere() ? result : null
  },

  /** New addresses for all songs: the old ones can die while the app is away, the stored files do not. */
  async renew() {
    const files = new Map((await readFiles()).map((file) => [file.id, file]))
    const before = get().songs || []
    const songs = before.filter(({ file }) => files.has(file.id)).map(({ file }) => toSong(files.get(file.id)))
    set({ songs })
    before.forEach(({ fileUrl }) => URL.revokeObjectURL(fileUrl))
    return songs
  },

  async remove(song) {
    await deleteFile(song.file.id)
    set({ songs: get().songs?.filter(({ _id }) => _id !== song._id) })
    await usePlayerStore.getState().removeFromQueue(song._id)
    URL.revokeObjectURL(song.fileUrl)
  },
}))

onDeadFiles(() => useLocalSongsStore.getState().renew())

onUserChange((before) => {
  const { songs = [] } = useLocalSongsStore.getState()
  useLocalSongsStore.setState({ owner: '', songs: undefined, error: '' })
  songs.forEach(({ fileUrl }) => URL.revokeObjectURL(fileUrl))
  if (before?.isDemo) readFiles().then(deleteOldDemos).catch(() => {})
})
