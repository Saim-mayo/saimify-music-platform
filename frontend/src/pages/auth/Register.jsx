import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Input, Skeleton } from '@/components/common'
import { Icon } from '@/components/ui'
import { useAuthStore } from '@/store'
import { extractFieldErrors, getRegisterFieldErrors } from '@/utils/authValidation'
import { buildOAuthUrl } from '@/config/runtime'
import { getApiErrorMessage } from '@/api'

export default function Register() {
  const { register, loading } = useAuthStore()
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState({})
  const [success, setSuccess] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const onGoogleLogin = () => {
    window.location.assign(buildOAuthUrl('/api/auth/google'))
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    setErrors({})
    setSuccess('')

    const validationErrors = getRegisterFieldErrors(form)
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors)
      return
    }

    try {
      const data = await register({ name: form.name.trim(), username: form.username.trim(), email: form.email.trim(), password: form.password })
      setSuccess(data?.message || 'Account created. Please check your email to verify before signing in.')
      setForm({ name: '', username: '', email: '', password: '', confirmPassword: '' })
    } catch (err) {
      const fieldErrors = extractFieldErrors(err)
      setErrors(fieldErrors)
      if (!fieldErrors.general) {
        setErrors((prev) => ({ ...prev, general: getApiErrorMessage(err, 'Unable to complete registration.') }))
      }
    }
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={onSubmit}>
        <div className="auth-card-top">
          <Link className="icon-button" to="/welcome" aria-label="Back">←</Link>
          <div style={{ textAlign: 'right' }}>
            <h1 style={{ marginBottom: 0 }}>Create account</h1>
            <p className="subtitle" style={{ marginBottom: 0 }}>Join Saimify</p>
          </div>
        </div>
        {loading ? <Skeleton className="auth-banner" lines={4} /> : null}
        {!loading ? (
          <>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              label="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              error={errors.name}
            />
            <Input
              id="username"
              name="username"
              autoComplete="username"
              label="Username"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              error={errors.username}
            />
            <Input
              id="email"
              name="email"
              autoComplete="email"
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={errors.email}
            />
            <div className="field">
              <span>Password</span>
              <div className="password-field-shell">
                <input
                  id="password"
                  name="password"
                  autoComplete="new-password"
                  className={`input ${errors.password ? 'input-error' : ''}`}
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label="Toggle password visibility"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
              {errors.password ? <small className="error-text">{errors.password}</small> : null}
            </div>
            <div className="field">
              <span>Confirm password</span>
              <div className="password-field-shell">
                <input
                  id="confirm-password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  className={`input ${errors.confirmPassword ? 'input-error' : ''}`}
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowConfirmPassword((value) => !value)}
                  aria-label="Toggle password visibility"
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showConfirmPassword ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
              {errors.confirmPassword ? <small className="error-text">{errors.confirmPassword}</small> : null}
            </div>
            {errors.general ? <div className="auth-banner auth-banner-error"><p style={{ marginBottom: 0 }}>{errors.general}</p></div> : null}
            {success ? <div className="auth-banner auth-banner-success"><p style={{ marginBottom: 0 }}>{success}</p></div> : null}
            <Button type="submit" disabled={loading}>{loading ? 'Creating account…' : 'Register'}</Button>
            <div className="auth-divider">or continue with</div>
            <div className="auth-socials">
              <button type="button" className="auth-social-btn" onClick={onGoogleLogin}>
                <span className="auth-social-icon">G</span>
                <span>Sign up with Google</span>
              </button>
              <button type="button" className="auth-social-btn" disabled title="Facebook sign-in is not yet supported by the backend">
                <span className="auth-social-icon">f</span>
                <span>Continue with Facebook</span>
              </button>
              <button type="button" className="auth-social-btn" disabled title="Apple sign-in is not yet supported by the backend">
                <span className="auth-social-icon"></span>
                <span>Continue with Apple</span>
              </button>
            </div>
            <p className="auth-link-row">
              Already have an account? <Link to="/login">Log in</Link>
            </p>
          </>
        ) : null}
      </form>
    </div>
  )
}
