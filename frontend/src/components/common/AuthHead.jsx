import { Link } from 'react-router-dom'
import { Icon } from '@/components/ui'

/** The first line of every login page: the way back and what this page is. */
export default function AuthHead({ title, back = '/login' }) {
  return (
    <div className="auth-card-top">
      <Link className="icon-button" to={back} aria-label="Back"><Icon name="back" size={20} /></Link>
      <h1>{title}</h1>
    </div>
  )
}
