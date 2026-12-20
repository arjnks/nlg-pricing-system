import React, { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest, getAccessToken, setAccessToken, UserProfile } from './api'

interface AuthContextValue {
  user: UserProfile | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  hasPerm: (code: string) => boolean
  hasRole: (code: string) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const boot = async () => {
      if (!getAccessToken()) {
        setLoading(false)
        return
      }
      try {
        const me = await apiRequest<UserProfile>('/api/v1/auth/me')
        setUser(me)
      } catch {
        setAccessToken(null)
        setUser(null)
      } finally {
        setLoading(false)
      }
    }
    boot()
  }, [])

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ access_token: string; user: UserProfile }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    setAccessToken(res.access_token)
    setUser(res.user)
  }

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' })
    } catch {
      // ignore logout error
    }
    setAccessToken(null)
    setUser(null)
  }

  const hasPerm = (code: string) => !!user?.permissions.includes(code)
  const hasRole = (code: string) => !!user?.roles.includes(code)

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasPerm, hasRole }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
