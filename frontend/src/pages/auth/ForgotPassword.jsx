import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthHead, Button, Input } from '@/components/common'
import { extractFieldErrors, getForgotPasswordFieldErrors } from '@/utils/authValidation'
import useAuthActions from '@/features/auth/useAuthActions'

export default function ForgotPassword() {
  const { forgotPassword } = useAuthActions()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState({})

  const handleSubmit = async (event) => {
    event.preventDefault()
    setLoading(true)
    setErrors({})
    setMessage('')

    const validationErrors = getForgotPasswordFieldErrors({ email })
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors)
      setLoading(false)
      return
    }

    try {
      const data = await forgotPassword({ email: email.trim() })
      setMessage(data?.message || 'If an account with that email exists, a reset link has been sent.')
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      setErrors(fieldErrors)
      if (!fieldErrors.general) {
        setErrors({ general: err?.response?.data?.message || 'Unable to request a password reset right now.' })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={handleSubmit} aria-busy={loading}>
        <AuthHead title="Forgot password" />
        <p className="auth-intro">We send you a link to choose a new one.</p>
        <Input
          id="forgot-email"
          name="email"
          autoComplete="email"
          label="Email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onInput={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        {errors.general ? <p className="error-banner" role="alert">{errors.general}</p> : null}
        {message ? <p className="success-banner" role="status">{message}</p> : null}
        <Button type="submit" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</Button>
        <p className="auth-link-row"><Link to="/login">Back to login</Link></p>
      </form>
    </div>
  )
}
