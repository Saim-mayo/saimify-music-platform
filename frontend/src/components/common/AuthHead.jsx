import { Link } from 'react-router-dom'
import SaimifyLogo from '@/components/SaimifyLogo'
import { Icon } from '@/components/ui'

/** The first line of every login page: the way back, what this page is, and whose app it is. */
export default function AuthHead({ title, back = '/login' }) {
  return (
    <div className="auth-head">
      <Link className="key" to={back} aria-label="Back"><Icon name="back" size={24} /></Link>
      <h1>{title}</h1>
      <SaimifyLogo size={34} />
    </div>
  )
}
