import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store'
import { AuthHead, Button, DemoButton, Input } from '@/components/common'
import { extractFieldErrors, getLoginFieldErrors } from '@/utils/authValidation'
import { getApiErrorMessage } from '@/api'
import useAuthActions from '@/features/auth/useAuthActions'
import GoogleButton from './GoogleButton'
import PasswordField from './PasswordField'

export default function Login() {
  const { resendVerification } = useAuthActions()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, login, loading } = useAuthStore()
  const [form, setForm] = useState({ identifier: '', password: '' })
  const [errors, setErrors] = useState({})
  const [isSending, setIsSending] = useState(false)
  const [resending, setResending] = useState(false)
  const [notice, setNotice] = useState('')

  const onSubmit = async (event) => {
    event.preventDefault()
    setErrors({})
    setNotice('')

    const validationErrors = getLoginFieldErrors(form)
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors)
      return
    }

    setIsSending(true)
    try {
      const payload = form.identifier.includes('@')
        ? { email: form.identifier.trim(), password: form.password }
        : { username: form.identifier.trim(), password: form.password }

      await login(payload)
      const redirectTo = location.state?.from?.pathname || '/'
      navigate(redirectTo, { replace: true })
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      const responseMessage = getApiErrorMessage(err, 'Unable to log in right now.')
      const banReason = err?.response?.data?.reason
      setErrors(fieldErrors)
      if (!fieldErrors.general) {
        setErrors((prev) => ({
          ...prev,
          general: banReason ? `${responseMessage}: ${banReason}` : responseMessage
        }))
      }
    } finally {
      setIsSending(false)
    }
  }

  const onResendVerification = async () => {
    const identifier = form.identifier.trim()
    if (!identifier) {
      setErrors({ general: 'Enter your email address to resend the verification link.' })
      return
    }

    setResending(true)
    setErrors({})

    try {
      await resendVerification({ email: identifier })
      setNotice('If an account with that email exists and is not yet verified, a new verification link has been sent.')
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      if (Object.keys(fieldErrors).length) {
        setErrors(fieldErrors)
      } else {
        setErrors({ general: getApiErrorMessage(err, 'Unable to resend the verification email right now.') })
      }
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={onSubmit} aria-busy={isSending}>
        <AuthHead title="Log in" back={user ? '/home' : '/welcome'} />
        <Input
          id="identifier"
          name="identifier"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck="false"
          label="Email or username"
          value={form.identifier}
          onChange={(e) => setForm({ ...form, identifier: e.target.value })}
          onInput={(e) => setForm((prev) => ({ ...prev, identifier: e.target.value }))}
          error={errors.identifier}
        />
        <PasswordField
          id="password"
          name="password"
          autoComplete="current-password"
          label="Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          onInput={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
          error={errors.password}
        />
        <Link to="/forgot-password" className="auth-forgot">Forgot password?</Link>
        {errors.general ? (
          <div className="error-banner" role="alert">
            <span>{errors.general}</span>
            {errors.general === 'Please verify your email before logging in' ? (
              <button type="button" className="btn btn-ghost btn-compact" onClick={onResendVerification} disabled={resending}>
                {resending ? 'Sending…' : 'Resend verification email'}
              </button>
            ) : null}
          </div>
        ) : null}
        {notice ? <p className="success-banner" role="status">{notice}</p> : null}
        <Button type="submit" disabled={loading}>{isSending ? 'Logging in…' : 'Log in'}</Button>
        <p className="auth-divider">or</p>
        <GoogleButton>Continue with Google</GoogleButton>
        <p className="auth-divider">Just looking around?</p>
        <DemoButton variant="ghost" />
        <p className="auth-link-row">New here? <Link to="/register">Create account</Link></p>
      </form>
    </div>
  )
}
