/** The sign of YouTube. It stands beside every picture and every song that comes from there (their rules). */
export default function YouTubeSign({ source }) {
  return source === 'youtube' ? <i className="youtube-sign" role="img" aria-label="YouTube" /> : null
}
