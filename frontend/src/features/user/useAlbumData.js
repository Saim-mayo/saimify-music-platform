import { useEffect, useState } from 'react'
import { getAlbumById, unwrapEntity } from '@/api'

const LOADING = { album: null, loading: true, error: '' }

// There is no such album, or it is private. To ask again would not help.
const isMissing = (error) => [400, 404].includes(error.response?.status)

const sayProblem = (error) => {
  if (isMissing(error)) return ''
  return error.response?.status === 401 ? 'Your login has ended. Please log in again.' : 'This album did not load. Check your connection.'
}

/** An album with its songs. No album and no error means that it does not exist. */
export function useAlbumData(albumId) {
  const [data, setData] = useState(LOADING)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let isOld = false
    const show = (part) => { if (!isOld) setData({ ...LOADING, loading: false, ...part }) }

    setData(LOADING)
    getAlbumById(albumId)
      .then((answer) => show({ album: unwrapEntity(answer, ['album']) }))
      .catch((error) => show({ error: sayProblem(error) }))
    return () => { isOld = true }
  }, [albumId, tries])

  return { ...data, retry: () => setTries((count) => count + 1) }
}

export default useAlbumData
