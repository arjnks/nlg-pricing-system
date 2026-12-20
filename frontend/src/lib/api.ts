export interface UserProfile {
  id: string
  employee_code: string | null
  email: string
  full_name: string
  department: string | null
  roles: string[]
  permissions: string[]
  last_login_at: string | null
}

let accessToken: string | null = localStorage.getItem('nlg_access_token')

export function setAccessToken(token: string | null) {
  accessToken = token
  if (token) {
    localStorage.setItem('nlg_access_token', token)
  } else {
    localStorage.removeItem('nlg_access_token')
  }
}

export function getAccessToken(): string | null {
  return accessToken
}

async function tryRefresh(): Promise<boolean> {
  const res = await fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  })
  if (!res.ok) {
    setAccessToken(null)
    return false
  }
  const data = await res.json()
  setAccessToken(data.access_token)
  return true
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const headers = new Headers(options.headers || {})
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  })

  if (res.status === 401 && retry && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      return apiRequest<T>(path, options, false)
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const errData = await res.json()
      msg = typeof errData.detail === 'string' ? errData.detail : JSON.stringify(errData.detail || errData)
    } catch {
      // ignore non-json error
    }
    throw new ApiError(res.status, msg)
  }

  return (await res.json()) as T
}

export async function downloadFile(path: string, filename: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers || {})
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, { ...options, headers, credentials: 'include' })
  if (!res.ok) {
    let msg = `Export failed (${res.status})`
    try {
      const d = await res.json()
      msg = d.detail || msg
    } catch {
      // noop
    }
    throw new ApiError(res.status, msg)
  }

  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
