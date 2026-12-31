/** One shape for both: the corners of the triangle move and become the two bars. */
export default function PlayPause({ isPlaying = false }) {
  return <span className={`play-pause${isPlaying ? ' is-playing' : ''}`} aria-hidden="true" />
}
