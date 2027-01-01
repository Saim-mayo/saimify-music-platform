import { create } from 'zustand'
import { onUserChange, useAuthStore } from './authStore'
import { deleteFile, readFiles, storeFile } from './localFiles'
import { onDeadFiles, usePlayerStore } from './playerStore'

const ENDING = /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i
const isAudio = ({ name, type }) => type.startsWith('audio/') || ENDING.test(name)

const getUser = () => useAuthStore.getState().user

// A long list takes time to draw, so many new songs come into it in groups.
const GROUP_MS = 500

/** "03 - Atif_Aslam - Aadat.mp3" is the song Aadat by Atif Aslam. The number is its place on the album, but 295 is a song. */
export const readName = (fileName) => {
  const name = fileName.replace(ENDING, '').replaceAll('_', ' ').trim().replace(/^(0\d\d|\d{1,2})\s*[-.]\s+/, '')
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
      if (get().owner !== owner) return
      const known = new Map(get().songs?.map((song) => [song.file.id, song]))
      set({ songs: files.filter((file) => file.owner === owner).map((file) => known.get(file.id) || toSong(file)).reverse(), error: '' })
    } catch {
      // An iPhone that was away can only open its storage again when the page is loaded anew. The songs are still there.
      if (get().owner === owner) set({ songs: get().songs || [], error: 'Your files cannot be read right now. Close Saimify and open it again. A private window keeps no files.' })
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

    let waiting = [] // stored, and not in the list yet
    let shownAt = 0
    const show = () => {
      const songs = get().songs || []
      // A visit in between may have read them already.
      const fresh = waiting.filter(({ id }) => !songs.some((song) => song.file.id === id))
      if (isHere() && fresh.length) set({ songs: [...fresh.map(toSong), ...songs] })
      waiting = []
      shownAt = Date.now()
    }

    for (const file of files) {
      if (!isHere()) break
      const known = [...waiting, ...(get().songs || []).map((song) => song.file)]
      const isThere = known.some(({ name, size }) => name === file.name && size === file.size)
      if (!isAudio(file)) result.refused += 1
      else if (isThere) result.twice += 1
      else if (!file.size) result.failed += 1 // deleted since it was chosen
      else {
        try {
          waiting.unshift(await storeFile({ owner, isDemo, name: file.name, size: file.size, file }))
          result.added += 1
          if (Date.now() - shownAt > GROUP_MS) show()
        } catch (error) {
          result.isFull = error?.name === 'QuotaExceededError'
          if (result.isFull) break
          result.failed += 1
        }
      }
    }
    show()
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

onUserChange(() => {
  const { songs = [] } = useLocalSongsStore.getState()
  useLocalSongsStore.setState({ owner: '', songs: undefined, error: '' })
  songs.forEach(({ fileUrl }) => URL.revokeObjectURL(fileUrl))
})

// Nobody can open a demo again when it is over. So its files go too, and those of real accounts stay.
const deleteOldDemos = async () => {
  const files = await readFiles()
  const running = getUser()?._id
  await Promise.all(files.filter(({ isDemo, owner }) => isDemo && owner !== running).map(({ id }) => deleteFile(id)))
}

// The server has just said who is logged in, or that nobody is. A tab that only still shows somebody knows nothing about
// a demo in another tab, and without an answer a demo that runs would lose its files.
const isAnswered = ({ initialized, serverError }) => initialized && !serverError
useAuthStore.subscribe((now, before) => {
  if (isAnswered(now) && (!isAnswered(before) || now.user?._id !== before.user?._id)) deleteOldDemos().catch(() => {})
})
