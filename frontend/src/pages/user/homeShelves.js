import { GENRES } from '../../domain/genres.js'

// A kind with one song looks like a mistake, so such songs share the last place.
const SMALLEST_KIND = 2
const DAY_MS = 86_400_000

const SHELF = 10
const SMALLEST_SHELF = 3 // fewer do not even fill the screen of a phone
const DECK = 8
const SMALLEST_DECK = 4
const DECK_KINDS = 6 // what most people look for stands at the top
const BEST_KNOWN = 20 // every kind begins with the songs that everybody knows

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

/**
 * Every song stands in one place. What this user has heard is in "Recently played", so it is not in "Most
 * played", and the big covers are of others again. In their kind all of them come last: none is lost.
 * free: how many songs of a kind stand nowhere else.
 */
export const arrange = (songs = [], history = [], now = Date.now()) => {
  const taken = new Set()
  const isFree = ({ _id }) => !taken.has(_id)
  const take = (list) => {
    list.forEach(({ _id }) => taken.add(_id))
    return list
  }

  const recent = take(withoutTwins(history).slice(0, SHELF))
  const played = mostPlayed(songs).filter(isFree).slice(0, SHELF)
  const hot = take(played.length < SMALLEST_SHELF ? [] : played)

  const kinds = groupByGenre(songs)
  const best = kinds.slice(0, DECK_KINDS).map((kind) => ({ songs: kind.songs.slice(0, BEST_KNOWN) }))
  const fresh = pickOfTheDay(best.map((kind) => ({ songs: kind.songs.filter(isFree) })), DECK, now)
  // An app with a few songs has to show some of them twice.
  const deck = take(fresh.length < SMALLEST_DECK
    ? withoutTwins([...fresh, ...pickOfTheDay(best, DECK, now)]).slice(0, SMALLEST_DECK)
    : fresh)

  const freeFirst = (kind) => {
    const free = kind.songs.filter(isFree)
    return { ...kind, songs: [...free, ...kind.songs.filter((song) => !isFree(song))], free: free.length }
  }
  return { deck, kinds: kinds.map(freeFirst), recent, hot }
}

/** The albums with their whole songs, and the songs that are on none of them. */
export const sortUploads = (songs = [], albums = []) => {
  const songsById = new Map(songs.map((song) => [song._id, song]))
  const full = albums
    .map((album) => ({ ...album, songs: (album.musics || []).map(({ _id }) => songsById.get(_id)).filter(Boolean) }))
    .filter((album) => album.songs.length)
  const onAlbum = new Set(full.flatMap((album) => album.songs))
  return { albums: full, singles: songs.filter((song) => !onAlbum.has(song)) }
}
