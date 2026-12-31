import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '@/api'
import { PlayPause } from '@/components/ui'
import { useAuthStore } from '@/store'
import { hasDemo } from '@/store/demoMemory'
import Button from './Button'

/**
 * One click, no sign-up: the server makes a temporary account for this visitor. Somebody who comes back on
 * another day goes on with the same one, with all the playlists in it.
 */
export default function DemoButton({ variant }) {
  const { startDemo, fetchMe } = useAuthStore.getState()
  const navigate = useNavigate()
  const [isRunning] = useState(hasDemo)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleClick = async () => {
    setBusy(true)
    setError('')
    try {
      const user = isRunning ? await fetchMe() : null
      // Without an answer nobody knows whether the old one is over. A new one would take its place.
      if (isRunning && useAuthStore.getState().serverError) throw new Error('We cannot reach the server right now. Please try again in a moment.')
      if (!user?.isDemo) await startDemo() // none before, or it is over
      navigate('/', { replace: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to start the demo right now.'))
      setBusy(false)
    }
  }

  return (
    <div className="demo-start">
      <Button variant={variant} onClick={handleClick} disabled={busy}>
        <PlayPause />
        {busy ? 'Opening the demo…' : isRunning ? 'Continue the demo' : 'Try the demo'}
      </Button>
      {error
        ? <small className="error-text" role="alert">{error}</small>
        : <small>No sign-up needed. For 7 days, every feature is open.</small>}
    </div>
  )
}
