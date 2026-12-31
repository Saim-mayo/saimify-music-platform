import { Link } from 'react-router-dom'
import { DemoButton } from '@/components/common'
import { runtime } from '@/config/runtime'

export default function Welcome() {
  return (
    <div className="auth-welcome">
      <div className="auth-welcome-card">
        <div className="lamp" aria-hidden="true"><i /><i /><i /></div>
        <h1>Start listening</h1>
        <p>Pakistani, Punjabi, Bollywood and Sufi songs, and a room that takes the colour of the music.</p>

        <div className="auth-welcome-actions">
          <DemoButton />
          <div className="auth-welcome-pair">
            <Link className="btn btn-ghost" to="/register">Create account</Link>
            <Link className="btn btn-ghost" to="/login">Log in</Link>
          </div>
        </div>

        <div className="creator-signature">
          Crafted and developed by{' '}
          <a href={runtime.creatorProfileUrl} target="_blank" rel="noreferrer">Muhammad Saim Akhtar</a>
          <br />
          <a href="/privacy.html">Privacy policy</a>
        </div>
      </div>
    </div>
  )
}
