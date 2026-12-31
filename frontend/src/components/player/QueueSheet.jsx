import { useState } from 'react'
import { PlaylistChoice } from '@/components/song'
import { Icon, Sheet } from '@/components/ui'
import PlayerExtras from './PlayerExtras'

/** The player page of a phone: what comes next, and everything the stage has no room for. */
export default function QueueSheet({ track, onClose }) {
  // The song may change while somebody chooses, so the first one is kept.
  const [choiceFor, setChoiceFor] = useState('')

  const head = choiceFor ? (
    <>
      <button type="button" className="key" onClick={() => setChoiceFor('')} aria-label="Back to the queue"><Icon name="back" size={22} /></button>
      <h2>Add to playlist</h2>
    </>
  ) : null

  return (
    <Sheet title={choiceFor ? 'Add to playlist' : 'Queue'} head={head} onClose={onClose}>
      {choiceFor ? <PlaylistChoice songId={choiceFor} /> : (
        <div className="queue-sheet"><PlayerExtras track={track} onAddToPlaylist={() => setChoiceFor(track._id)} /></div>
      )}
    </Sheet>
  )
}
