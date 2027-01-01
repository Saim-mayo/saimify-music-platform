import { useEffect, useState } from 'react'
import { getApiErrorMessage, searchArtists, searchSongs, unwrapCollection } from '@/api'
import { onUserChange } from '@/store/authStore'

const NOTHING = { words: '', key: '', songs: [], artists: [], error: '' }

// The last answer stays here. Whoever comes back from another page finds the list at once, at the place where it was.
let last = NOTHING
onUserChange(() => { last = NOTHING })

// The server puts first what is played most. But nothing may move away from under the finger, so the same songs keep
// the order in which they stand on the page.
const inOldOrder = (old, songs) => {
  const songsById = new Map(songs.map((song) => [song._id, song]))
  const sorted = old.map(({ _id }) => songsById.get(_id))
  return sorted.length === songs.length && sorted.every(Boolean) ? sorted : songs
}

/**
 * Songs and artists for the words of the user. While new ones are on their way the old ones stay,
 * so the list does not blink with every letter.
 */
export function useSearchData(query, genre) {
  const [tries, setTries] = useState(0)
  const words = `${query}|${genre}`
  const key = `${words}|${tries}`
  const [found, setFound] = useState(() => (last.words === words ? { ...last, key } : NOTHING))

  useEffect(() => {
    if (!query) return undefined
    let isOld = false
    Promise.all([searchSongs(query, genre), searchArtists(query)])
      .then(([songs, artists]) => {
        if (isOld) return
        const news = unwrapCollection(songs, ['results', 'songs'])
        last = {
          words,
          songs: last.words === words ? inOldOrder(last.songs, news) : news,
          artists: unwrapCollection(artists, ['results', 'artists']),
          error: '',
        }
        setFound({ ...last, key })
      })
      .catch((error) => {
        if (isOld) return
        // The list of these words is there already, and then nobody has to hear of the problem.
        setFound(last.words === words ? { ...last, key } : { ...NOTHING, key, error: getApiErrorMessage(error, 'Search failed.') })
      })
    return () => { isOld = true }
  }, [query, genre, words, key])

  const { songs, artists, error } = query ? found : NOTHING
  return { songs, artists, error, loading: Boolean(query) && found.key !== key, retry: () => setTries((count) => count + 1) }
}

export default useSearchData
