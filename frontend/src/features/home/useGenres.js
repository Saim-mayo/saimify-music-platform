import { useEffect, useMemo } from 'react'
import { GENRES } from '@/domain/genres'
import { useHomeStore } from '@/store'

/**
 * The kinds that have songs: a tile that leads to an empty page helps nobody. It is null as long as
 * the songs are on their way. When the known songs do not come, all kinds are there.
 */
export default function useGenres() {
  const { popular, own, errors, isLoading, load } = useHomeStore()

  useEffect(() => {
    if (!useHomeStore.getState().popular.length) void load()
  }, [load])

  return useMemo(() => {
    const songs = [...popular, ...own]
    if (errors.popular || !songs.length) return isLoading ? null : GENRES
    const used = new Set(songs.map((song) => song.genre))
    return GENRES.filter(({ name }) => used.has(name))
  }, [popular, own, errors, isLoading])
}
