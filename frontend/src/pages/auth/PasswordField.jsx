import { useState } from 'react'
import { Input } from '@/components/common'
import { Icon } from '@/components/ui'

/** A password field with a button that shows what was typed. */
export default function PasswordField(props) {
  const [isShown, setIsShown] = useState(false)

  return (
    <Input {...props} type={isShown ? 'text' : 'password'}>
      <button type="button" className="key" onClick={() => setIsShown(!isShown)} aria-label="Toggle password visibility" aria-pressed={isShown} title={isShown ? 'Hide password' : 'Show password'}>
        <Icon name={isShown ? 'eyeOff' : 'eye'} size={20} />
      </button>
    </Input>
  )
}
