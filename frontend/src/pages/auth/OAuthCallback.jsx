import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '@/store'
import { AuthHead, LoadingSpinner } from '@/components/common'
import useAuthActions from '@/features/auth/useAuthActions'

export default function OAuthCallback() {
  const { exchangeOAuthCode } = useAuthActions()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [error, setError] = useState('')
  const fetchMe = useAuthStore((state) => state.fetchMe)

  useEffect(() => {
    const run = async () => {
      const code = searchParams.get('code')
      if (!code) {
        setError('Google sign-in was not completed correctly.')
        return
      }

      try {
        await exchangeOAuthCode(code)
        const user = await fetchMe()
        if (user) {
          navigate('/', { replace: true })
          return
        }

        setError('We could not finish your Google sign-in.')
      } catch {
        setError('We could not finish your Google sign-in.')
      }
    }

    run()
  }, [exchangeOAuthCode, fetchMe, navigate, searchParams])

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <AuthHead title="Google sign-in" />
        {error ? (
          <>
            <p className="error-banner" role="alert">{error}</p>
            <Link className="btn" to="/login">Back to login</Link>
          </>
        ) : <LoadingSpinner label="Finishing sign-in…" />}
      </div>
    </div>
  )
}
