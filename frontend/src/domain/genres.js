/**
 * The kinds of songs, in the order friends look for them. The server knows the same names, see
 * backend/src/constants/musicGenres.js.
 * hue: the light of the kind, on its tile and in the room when a cover cannot be read.
 */
export const GENRES = [
  { name: 'Pakistani', hue: 160 },
  { name: 'Punjabi', hue: 350 },
  { name: 'Bollywood', hue: 30 },
  { name: 'Sufi', hue: 300 },
  { name: 'Pop', hue: 12 },
  { name: 'Rock', hue: 45 },
  { name: 'Hip-Hop', hue: 275 },
  { name: 'Indie', hue: 250 },
  { name: 'Lofi', hue: 215 },
  { name: 'R&B', hue: 85 },
  { name: 'Folk', hue: 70 },
  { name: 'Classical', hue: 120 },
  { name: 'Electronic', hue: 190 },
  { name: 'Jazz', hue: 320 },
]

// For songs that fit nowhere else. Nobody looks for it, so it has no tile.
export const OTHER = 'Other'

export const hueOfGenre = (genre) => GENRES.find(({ name }) => name === genre)?.hue
