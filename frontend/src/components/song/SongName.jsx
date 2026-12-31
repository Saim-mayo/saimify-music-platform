/**
 * The name of a song and what stands under it. Three small bars dance beside the song that plays.
 * A song of YouTube carries its sign: in a list of both kinds everybody must see where it comes from.
 */
export default function SongName({ title, note, source }) {
  return (
    <span className="song-name">
      <strong title={title} dir="auto"><span className="bars" aria-hidden="true"><i /><i /><i /></span>{title}</strong>
      <small>{source === 'youtube' ? <i className="youtube-sign" role="img" aria-label="YouTube" /> : null}{note}</small>
    </span>
  )
}
