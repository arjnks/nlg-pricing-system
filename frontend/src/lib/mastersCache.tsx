import React, { createContext, useCallback, useContext, useRef } from 'react'
import { apiRequest } from './api'

export interface MastersBundle {
  carriers: any[]
  ports: any[]
  agents: any[]
  reference: any
}

interface MastersCacheCtx {
  getCarriers: (includeInactive?: boolean) => Promise<any[]>
  getPorts: (includeInactive?: boolean) => Promise<any[]>
  getAgents: (includeInactive?: boolean) => Promise<any[]>
  getReference: (includeInactive?: boolean) => Promise<any>
  invalidateAll: () => void
}

const MastersCacheContext = createContext<MastersCacheCtx | null>(null)

export function MastersCacheProvider({ children }: { children: React.ReactNode }) {
  const cacheRef = useRef<Record<string, any>>({})

  const fetchCached = useCallback(async (key: string, url: string) => {
    if (key in cacheRef.current) return cacheRef.current[key]
    const data = await apiRequest(url)
    cacheRef.current[key] = data
    return data
  }, [])

  const getCarriers = useCallback(
    (includeInactive = false) =>
      fetchCached(
        includeInactive ? 'carriers:all' : 'carriers:active',
        `/api/v1/masters/carriers${includeInactive ? '?include_inactive=true' : ''}`
      ),
    [fetchCached]
  )

  const getPorts = useCallback(
    (includeInactive = false) =>
      fetchCached(
        includeInactive ? 'ports:all' : 'ports:active',
        `/api/v1/masters/ports${includeInactive ? '?include_inactive=true' : ''}`
      ),
    [fetchCached]
  )

  const getAgents = useCallback(
    (includeInactive = false) =>
      fetchCached(
        includeInactive ? 'agents:all' : 'agents:active',
        `/api/v1/masters/load-port-agents${includeInactive ? '?include_inactive=true' : ''}`
      ),
    [fetchCached]
  )

  const getReference = useCallback(
    (includeInactive = false) =>
      fetchCached(
        includeInactive ? 'reference:all' : 'reference:active',
        `/api/v1/masters/reference${includeInactive ? '?include_inactive=true' : ''}`
      ),
    [fetchCached]
  )

  const invalidateAll = useCallback(() => {
    cacheRef.current = {}
  }, [])

  return (
    <MastersCacheContext.Provider value={{ getCarriers, getPorts, getAgents, getReference, invalidateAll }}>
      {children}
    </MastersCacheContext.Provider>
  )
}

export function useMastersCache() {
  const ctx = useContext(MastersCacheContext)
  if (!ctx) throw new Error('useMastersCache must be used inside MastersCacheProvider')
  return ctx
}
