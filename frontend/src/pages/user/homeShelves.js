import { GENRES } from '../../domain/genres.js'

// A kind with one song looks like a mistake, so such songs share the last place.
const SMALLEST_KIND = 2
const DAY_MS = 86_400_000

export const groupByGenre = (songs = []) => {
  const kinds = []
  const placed = new Set()

  for (const { name } of GENRES) {
    const list = songs.filter((song) => song?.genre === name)
    if (list.length < SMALLEST_KIND) continue
    list.forEach((song) => placed.add(song))
    kinds.push({ name, songs: list, address: `/search?q=${encodeURIComponent(name)}` })
  }

  const rest = songs.filter((song) => !placed.has(song))
  if (rest.length) kinds.push({ name: 'More songs', songs: rest })

  return kinds
}

/**
 * The songs that artists have uploaded come second, with their albums. They can do what a video of
 * YouTube must not: play on in the background. Further back they were outside the screen of a phone.
 */
export const withOwnSongs = (kinds, songs = [], albums = []) => {
  if (!songs.length) return kinds
  const own = { name: 'Background play', note: 'These songs play on when the screen is off or another app is open.', songs, albums }
  return [...kinds.slice(0, 1), own, ...kinds.slice(1)]
}

/**
 * The big covers at the top: one song of every kind, then the next one of every kind. Every day
 * begins at another song, so Home does not look the same for weeks.
 */
export const pickOfTheDay = (kinds, count, now = Date.now()) => {
  const day = Math.floor(now / DAY_MS)
  const picks = []
  for (let round = 0; picks.length < count; round += 1) {
    const left = kinds.filter(({ songs }) => songs.length > round)
    if (!left.length) break
    picks.push(...left.map(({ songs }) => songs[(day + round) % songs.length]))
  }
  return picks.slice(0, count)
}

export const mostPlayed = (songs = []) => songs
  .filter((song) => song?.playCount > 0)
  .sort((a, b) => b.playCount - a.playCount)

/** Somebody who hears a song three times has it three times in the history, but once is enough. */
export const withoutTwins = (songs = []) => {
  const seen = new Set()
  return songs.filter((song) => {
    const id = song?._id
    if (!id || seen.has(id)) return false
    seen.add(id)
    return true
  })
}
