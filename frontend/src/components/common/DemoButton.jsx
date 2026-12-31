import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '@/api'
import { PlayPause } from '@/components/ui'
import { useAuthStore } from '@/store'
import Button from './Button'

/** One click, no sign-up: the server makes a temporary account for this visitor. */
export default function DemoButton({ variant }) {
  const startDemo = useAuthStore((state) => state.startDemo)
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleClick = async () => {
    setBusy(true)
    setError('')
    try {
      await startDemo()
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
        {busy ? 'Opening the demo…' : 'Try the demo'}
      </Button>
      {error
        ? <small className="error-text" role="alert">{error}</small>
        : <small>No sign-up needed. You get your own account for a day.</small>}
    </div>
  )
}
