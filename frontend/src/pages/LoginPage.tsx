import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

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
          <h1 className="text-xl font-bold text-brand-navy">NLG Freight Pricing System</h1>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Internal company platform for shipping-line rate management, enquiry, and comparison.
          </p>

          {error && <div className="alert-err mt-4">{error}</div>}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="login-email">
                Employee Email
              </label>
              <input
                id="login-email"
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
              />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs font-medium text-slate-500">
            Authorized internal employees only. All actions are logged.
          </p>
        </div>
      </div>
    </div>
  )
}
