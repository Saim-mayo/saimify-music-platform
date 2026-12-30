import { useCallback, useEffect, useState } from 'react'
import { getAllAlbums, getApiErrorMessage, getHistory, getTrending, getVideoSongs, unwrapCollection } from '@/api'

export default function useHomeData() {
  const [data, setData] = useState({ history: [], albums: [], trending: [], popular: [] })
  const [status, setStatus] = useState({ history: 'loading', albums: 'loading', trending: 'loading' })
  const [errors, setErrors] = useState({ history: '', albums: '', trending: '' })

  const loadHistory = useCallback(async () => {
    setStatus((current) => ({ ...current, history: 'loading' }))
    setErrors((current) => ({ ...current, history: '' }))

    try {
      const historyResult = await getHistory()
      setData((current) => ({
        ...current,
        history: unwrapCollection(historyResult, ['history']).map((entry) => entry?.song || entry),
      }))
      setErrors((current) => ({ ...current, history: '' }))
      setStatus((current) => ({ ...current, history: 'success' }))
    } catch (error) {
      setErrors((current) => ({
        ...current,
        history: getApiErrorMessage(error, 'Unable to load your recent listens.'),
      }))
      setStatus((current) => ({ ...current, history: 'error' }))
    }
  }, [])

  const load = useCallback(async () => {
    setStatus({ history: 'loading', albums: 'loading', trending: 'loading' })
    setErrors({ history: '', albums: '', trending: '' })

    const results = await Promise.allSettled([
      getHistory(),
      getAllAlbums(1, 8),
      getTrending(),
      getVideoSongs(24),
    ])

    const [historyResult, albumsResult, trendingResult, popularResult] = results
    setData({
      history: historyResult.status === 'fulfilled'
        ? unwrapCollection(historyResult.value, ['history']).map((entry) => entry?.song || entry)
        : [],
      albums: albumsResult.status === 'fulfilled'
        ? unwrapCollection(albumsResult.value, ['albums'])
        : [],
      trending: trendingResult.status === 'fulfilled'
        ? unwrapCollection(trendingResult.value, ['songs'])
        : [],
      // An extra row: without it Home is complete, so it has no error text.
      popular: popularResult.status === 'fulfilled'
        ? unwrapCollection(popularResult.value, ['songs'])
        : [],
    })
    setErrors({
      history: historyResult.status === 'rejected' ? getApiErrorMessage(historyResult.reason, 'Unable to load your recent listens.') : '',
      albums: albumsResult.status === 'rejected' ? getApiErrorMessage(albumsResult.reason, 'Unable to load albums right now.') : '',
      trending: trendingResult.status === 'rejected' ? getApiErrorMessage(trendingResult.reason, 'Unable to load trending tracks.') : '',
    })
    setStatus({
      history: historyResult.status === 'fulfilled' ? 'success' : 'error',
      albums: albumsResult.status === 'fulfilled' ? 'success' : 'error',
      trending: trendingResult.status === 'fulfilled' ? 'success' : 'error',
    })
  }, [])

  useEffect(() => {
    void load()

    const handleHistoryRefresh = () => {
      void loadHistory()
    }

    window.addEventListener('history:refresh', handleHistoryRefresh)
    return () => window.removeEventListener('history:refresh', handleHistoryRefresh)
  }, [load, loadHistory])

  return {
    ...data,
    errors,
    loading: {
      history: status.history === 'loading',
      albums: status.albums === 'loading',
      trending: status.trending === 'loading',
    },
    reload: load,
  }
}
