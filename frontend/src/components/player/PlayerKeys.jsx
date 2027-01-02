import { Icon, PlayPause } from '@/components/ui'
import { usePlayerStore } from '@/store'
import { guardSlider } from '@/utils/secondTap'
import MiniWindowButton from './MiniWindowButton'

/** The keys of the player. A phone shows five of them, the others wait in the queue sheet. */
export default function PlayerKeys() {
  const isPlaying = usePlayerStore((state) => state.isPlaying)
  const isShuffled = usePlayerStore((state) => state.shuffleEnabled)
  const isRepeated = usePlayerStore((state) => state.repeatEnabled)
  const volume = usePlayerStore((state) => state.volume)
  const isMuted = usePlayerStore((state) => state.muted)
  const { togglePlay, skipPrevious, skipNext, skipBy, toggleShuffle, toggleRepeat, toggleMute, setVolume, clearPlaybackQueue } = usePlayerStore.getState()

  const key = (label, content, onClick, { className = '', isOn } = {}) => (
    <button type="button" className={`key ${className}${isOn ? ' is-on' : ''}`} onClick={onClick} aria-label={label} title={label}>
      {content}
    </button>
  )

  return (
    <>
      <div className="keys">
        {key(isShuffled ? 'Disable shuffle' : 'Enable shuffle', <Icon name="shuffle" size={24} />, toggleShuffle, { isOn: isShuffled })}
        {key('Rewind 10 seconds', '-10', () => skipBy(-10), { className: 'key--wide' })}
        {key('Previous track', <Icon name="previous" size={26} />, skipPrevious, { className: 'key--solid' })}
        {key(isPlaying ? 'Pause track' : 'Play track', <PlayPause isPlaying={isPlaying} />, togglePlay, { className: 'key--play' })}
        {key('Next track', <Icon name="next" size={26} />, skipNext, { className: 'key--solid' })}
        {key('Skip forward 30 seconds', '+30', () => skipBy(30), { className: 'key--wide' })}
        {key(isRepeated ? 'Disable repeat' : 'Enable repeat', <Icon name="repeat" size={22} />, toggleRepeat, { className: 'key--wide', isOn: isRepeated })}
        {key('Stop playback', <Icon name="stop" size={24} />, clearPlaybackQueue)}
      </div>
      <div className="loudness">
        {key(isMuted ? 'Unmute' : 'Mute', <Icon name={isMuted || volume === 0 ? 'mute' : 'volume'} size={22} />, toggleMute)}
        <input
          ref={guardSlider}
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={isMuted ? 0 : volume}
          style={{ '--at': `${(isMuted ? 0 : volume) * 100}%` }}
          onChange={(event) => setVolume(Number(event.target.value))}
          aria-label="Volume"
        />
        <MiniWindowButton />
      </div>
    </>
  )
}
