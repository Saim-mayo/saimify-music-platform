// The panels of Home: one for each kind of song, in the order friends look for them.
const PANELS = [
  { genre: 'Pakistani', tone: 'green' },
  { genre: 'Punjabi', tone: 'pink' },
  { genre: 'Bollywood', tone: 'red' },
  { genre: 'Sufi', tone: 'purple' },
]

// A panel with one song looks like a mistake, so such songs share the last panel.
const SMALLEST_PANEL = 2

export const groupByGenre = (songs = []) => {
  const panels = []
  const placed = new Set()

  for (const { genre, tone } of PANELS) {
    const list = songs.filter((song) => song?.genre === genre)
    if (list.length < SMALLEST_PANEL) continue
    list.forEach((song) => placed.add(song))
    panels.push({ name: genre, tone, songs: list })
  }

  const rest = songs.filter((song) => !placed.has(song))
  if (rest.length) panels.push({ name: 'More songs', tone: 'teal', songs: rest })

  return panels
}
