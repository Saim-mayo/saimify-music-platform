import { useEffect, useState } from 'react'
import { getApiErrorMessage, searchArtists, searchSongs, unwrapCollection } from '@/api'

const NOTHING = { key: '', songs: [], artists: [], error: '' }

/**
 * Songs and artists for the words of the user. While new ones are on their way the old ones stay,
 * so the list does not blink with every letter.
 */
export function useSearchData(query, genre) {
  const [found, setFound] = useState(NOTHING)
  const [tries, setTries] = useState(0)
  const key = `${query}|${genre}|${tries}`

  useEffect(() => {
    if (!query) return undefined
    let isOld = false
    Promise.all([searchSongs(query, genre), searchArtists(query)])
      .then(([songs, artists]) => {
        if (isOld) return
        setFound({ key, songs: unwrapCollection(songs, ['results', 'songs']), artists: unwrapCollection(artists, ['results', 'artists']), error: '' })
      })
      .catch((error) => {
        if (!isOld) setFound({ ...NOTHING, key, error: getApiErrorMessage(error, 'Search failed.') })
      })
    return () => { isOld = true }
  }, [query, genre, key])

  const { songs, artists, error } = query ? found : NOTHING
  return { songs, artists, error, loading: Boolean(query) && found.key !== key, retry: () => setTries((count) => count + 1) }
}

export default useSearchData
