import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AuthHead, Button, Input, LoadingSpinner } from '@/components/common'
import { validateEmail } from '@/utils/authValidation'
import useAuthActions from '@/features/auth/useAuthActions'

export default function VerifyEmail() {
  const { resendVerification, verifyEmail } = useAuthActions()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendMessage, setResendMessage] = useState('')
  // A link works only once, and in development React runs every effect twice.
  // The second run waits for this answer instead of sending the link again.
  const sent = useRef({ token: '', answer: null })

  useEffect(() => {
    if (!token) {
      setStatus('error')
      setMessage('Invalid verification link')
      return
    }

    let cancelled = false

    const runVerification = async () => {
      setStatus('loading')
      setMessage('')

      try {
        if (sent.current.token !== token) sent.current = { token, answer: verifyEmail(token) }
        const data = await sent.current.answer
        if (!cancelled) {
          setStatus('success')
          setMessage(data?.message || 'Email verified! You can now log in')
        }
      } catch (error) {
        if (!cancelled) {
          setStatus('error')
          setMessage(error?.response?.status === 400
            ? 'This link was already used or is too old. If your address is confirmed, you can log in. If not, get a new link here.'
            : 'Unable to verify your email right now.')
        }
      }
    }

    runVerification()

    return () => {
      cancelled = true
    }
  }, [token, verifyEmail])

  const handleResend = async (event) => {
    event.preventDefault()
    if (!email.trim() || !validateEmail(email)) {
      setStatus('error')
      setMessage('Enter a valid email address to resend the verification link.')
      return
    }

    setResending(true)
    setResendMessage('')

    try {
      await resendVerification({ email: email.trim() })
      setResendMessage('If an account with that email exists and is not yet verified, a new verification link has been sent.')
    } catch (error) {
      setStatus('error')
      setMessage(error?.response?.data?.message || 'Unable to resend the verification email right now.')
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <AuthHead title="Verify email" />

        {status === 'loading' ? <LoadingSpinner label="Checking your link…" /> : null}

        {status === 'success' ? (
          <>
            <p className="success-banner" role="status">{message}</p>
            <Link className="btn" to="/login">Go to login</Link>
          </>
        ) : null}

        {status === 'error' ? (
          <form className="auth-form" onSubmit={handleResend} aria-busy={resending}>
            {message ? <p className="error-banner" role="alert">{message}</p> : null}
            <Input
              id="verify-email"
              name="email"
              autoComplete="email"
              label="Email address"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onInput={(event) => setEmail(event.target.value)}
              error={!email || validateEmail(email) ? '' : 'Enter a valid email address.'}
            />
            {resendMessage ? <p className="success-banner" role="status">{resendMessage}</p> : null}
            <Button type="submit" disabled={resending}>{resending ? 'Sending…' : 'Resend verification email'}</Button>
            <p className="auth-link-row"><Link to="/login">Back to login</Link></p>
          </form>
        ) : null}
      </div>
    </div>
  )
}
