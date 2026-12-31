// The kinds of songs on Home, in the order friends look for them.
const KINDS = ['Pakistani', 'Punjabi', 'Bollywood', 'Sufi']

// A kind with one song looks like a mistake, so such songs share the last place.
const SMALLEST_KIND = 2

export const groupByGenre = (songs = []) => {
  const kinds = []
  const placed = new Set()

  for (const name of KINDS) {
    const list = songs.filter((song) => song?.genre === name)
    if (list.length < SMALLEST_KIND) continue
    list.forEach((song) => placed.add(song))
    kinds.push({ name, songs: list })
  }

  const rest = songs.filter((song) => !placed.has(song))
  if (rest.length) kinds.push({ name: 'More songs', songs: rest })

  return kinds
}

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
