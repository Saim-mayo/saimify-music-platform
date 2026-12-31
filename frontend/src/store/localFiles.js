// The files somebody has chosen from the own device. They lie in the storage of the browser and are
// never sent anywhere.
const NAME = 'saimify-files'
const FILES = 'files'

const asPromise = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

const open = () => {
  const request = window.indexedDB.open(NAME, 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(FILES, { keyPath: 'id', autoIncrement: true })
  }
  return asPromise(request)
}

// Opened for each task: an iPhone cuts a connection that stays open while the app is away.
const run = async (mode, ask) => {
  const database = await open()
  try {
    const change = database.transaction(FILES, mode)
    // Only the end of the transaction says that a file is really stored. A full phone says no there.
    const isDone = new Promise((resolve, reject) => {
      change.oncomplete = resolve
      change.onabort = () => reject(change.error)
    })
    const [answer] = await Promise.all([asPromise(ask(change.objectStore(FILES))), isDone])
    return answer
  } finally {
    database.close()
  }
}

/**
 * The files of all users of this browser, the oldest first: { id, owner, isDemo, name, size, file }.
 * Never through an index of the store: before iOS 26 the files from there are dead, or the page
 * crashes (https://bugs.webkit.org/show_bug.cgi?id=292142).
 */
export const readFiles = () => run('readonly', (files) => files.getAll())

/** Resolves with the stored copy. The file that was chosen can be moved or changed the next minute. */
export const storeFile = async (entry) => {
  const id = await run('readwrite', (files) => files.add(entry))
  return run('readonly', (files) => files.get(id))
}

export const deleteFile = (id) => run('readwrite', (files) => files.delete(id))
