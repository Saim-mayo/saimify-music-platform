import { Link } from 'react-router-dom'
import { DemoButton } from '@/components/common'
import { runtime } from '@/config/runtime'

export default function Welcome() {
  return (
    <div className="welcome">
      <header className="welcome-head">
        <div className="lamp" aria-hidden="true"><i /><i /><i /></div>
        <h1>Start listening</h1>
        <p><strong>Saimify</strong> plays Pakistani, Punjabi, Bollywood and Sufi songs, and the room takes the colour of the music.</p>
      </header>

      <div className="welcome-ways">
        <DemoButton />
        <div className="welcome-pair">
          <Link className="btn btn-ghost" to="/register">Create account</Link>
          <Link className="btn btn-ghost" to="/login">Log in</Link>
        </div>
        <footer className="creator-signature">
          <p>Crafted and developed by <a href={runtime.creatorProfileUrl} target="_blank" rel="noreferrer">Muhammad Saim Akhtar</a></p>
          <a href="/privacy.html">Privacy policy</a>
        </footer>
      </div>
    </div>
  )
}
