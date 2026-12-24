import React, { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { Alert } from '../components/ui/Alert'

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!loading && user) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(email, password)
      navigate('/')
    } catch (err: any) {
      setError(err.message || 'Sign in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="bg-login-ambient flex min-h-[100svh] items-center justify-center px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-surface-line bg-white shadow-elevated">
        <div className="bg-brand-orange-eased px-4 py-2">
          <img
            src="/brand/naver-line-banner-orange.jpg"
            alt="Naver Line - We bring you the World."
            width={438}
            height={96}
            decoding="sync"
            fetchPriority="high"
            className="mx-auto block h-24 w-auto bg-brand-orange object-contain"
          />
        </div>
        <div className="p-6 sm:p-7">
          <h1 className="text-xl font-bold tracking-[-0.01em] text-brand-navy">NLG Freight Pricing System</h1>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Internal company platform for shipping-line rate management, enquiry, and comparison.
          </p>

          {error && (
            <Alert tone="err" className="mt-4" onDismiss={() => setError('')}>
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="login-email">
                Employee Email or Username
              </label>
              <input
                id="login-email"
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@naverlineglobal.com"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="login-password">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 rounded p-1 text-slate-600 transition-colors hover:bg-surface-muted hover:text-brand-navy"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs font-medium text-slate-600">
            Authorized internal employees only. All actions are logged.
          </p>
        </div>
      </div>
    </div>
  )
}
