import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthHead, Button, Input } from '@/components/common'
import { useAuthStore } from '@/store'
import { extractFieldErrors, getRegisterFieldErrors } from '@/utils/authValidation'
import { getApiErrorMessage } from '@/api'
import GoogleButton from './GoogleButton'
import PasswordField from './PasswordField'

export default function Register() {
  const { register, loading, user } = useAuthStore()
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState({})
  const [success, setSuccess] = useState('')
  // A visitor of the demo comes from inside of the app and is still logged in.
  const back = user ? '/home' : '/welcome'

  const onSubmit = async (event) => {
    event.preventDefault()
    setErrors({})

    const validationErrors = getRegisterFieldErrors(form)
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors)
      return
    }

    try {
      const data = await register({ name: form.name.trim(), username: form.username.trim(), email: form.email.trim(), password: form.password })
      setSuccess(data?.message || 'Account created. Please check your email to verify before signing in.')
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      setErrors(fieldErrors)
      if (!fieldErrors.general) {
        setErrors((prev) => ({ ...prev, general: getApiErrorMessage(err, 'Unable to complete registration.') }))
      }
    }
  }

  // Every field of this form works the same way.
  const field = (name) => ({
    name,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
    error: errors[name],
  })

  // The next step is in the mailbox. An empty form here would ask for everything again.
  if (success) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <AuthHead title="Create account" back={back} />
          <p className="success-banner" role="status">{success}</p>
          <Link className="btn" to="/login">Go to login</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={onSubmit} aria-busy={loading}>
        <AuthHead title="Create account" back={back} />
        <div className="auth-pair">
          <Input id="name" autoComplete="name" label="Name" {...field('name')} />
          <Input id="username" autoComplete="username" autoCapitalize="none" spellCheck="false" label="Username" {...field('username')} />
        </div>
        <Input id="email" autoComplete="email" label="Email" type="email" {...field('email')} />
        <div className="auth-pair">
          <PasswordField id="password" autoComplete="new-password" label="Password" {...field('password')} />
          <PasswordField id="confirm-password" autoComplete="new-password" label="Confirm password" {...field('confirmPassword')} />
        </div>
        {errors.general ? <p className="error-banner" role="alert">{errors.general}</p> : null}
        <Button type="submit" disabled={loading}>{loading ? 'Creating account…' : 'Register'}</Button>
        <p className="auth-divider">or</p>
        <GoogleButton>Sign up with Google</GoogleButton>
        <p className="auth-link-row">Already have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  )
}
