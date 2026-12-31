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
    request.result.createObjectStore(FILES, { keyPath: 'id', autoIncrement: true }).createIndex('owner', 'owner')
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

/** The files of one user, the oldest first: { id, owner, name, size, file }. */
export const readFiles = (owner) => run('readonly', (files) => files.index('owner').getAll(owner))

/** Resolves with the id of the stored file. */
export const storeFile = (owner, file) => run('readwrite', (files) => files.add({ owner, name: file.name, size: file.size, file }))

export const deleteFile = (id) => run('readwrite', (files) => files.delete(id))
