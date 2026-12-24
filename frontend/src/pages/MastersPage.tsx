import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useMastersCache } from '../lib/mastersCache'
import { ReferenceMastersTab } from '../components/ReferenceMastersTab'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Pagination } from '../components/ui/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useToast } from '../components/ui/Toast'

type TabId = 'carriers' | 'ports' | 'agents' | 'reference'
const TABS: TabId[] = ['carriers', 'ports', 'agents', 'reference']

export function MastersPage() {
  const { hasPerm } = useAuth()
  const { getCarriers, getPorts, getAgents, getReference, invalidateAll } = useMastersCache()
  const { notify } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const uid = useId()
  const canWrite = hasPerm('master:write')

  const initialTab = searchParams.get('tab') as TabId
  const [tab, setTab] = useState<TabId>(TABS.includes(initialTab) ? initialTab : 'carriers')

  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [agents, setAgents] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [newCarrier, setNewCarrier] = useState({ name: '', scac_code: '' })
  const [newPort, setNewPort] = useState({ name: '', country: '', unlocode: '', location_type: 'SEAPORT' })
  const [newAgent, setNewAgent] = useState({ name: '', country: '', contact_info: '', notes: '' })

  const [editCarrier, setEditCarrier] = useState<any>(null)
  const [editPort, setEditPort] = useState<any>(null)
  const [editAgent, setEditAgent] = useState<any>(null)

  const [toggleTarget, setToggleTarget] = useState<{ kind: 'carriers' | 'ports' | 'load-port-agents'; row: any } | null>(null)
  const [toggleBusy, setToggleBusy] = useState(false)

  const selectTab = (next: TabId) => {
    setTab(next)
    setPage(1)
    setSearchParams({ tab: next }, { replace: true })
  }

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    const idx = TABS.indexOf(tab)
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      selectTab(TABS[(idx + 1) % TABS.length])
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      selectTab(TABS[(idx - 1 + TABS.length) % TABS.length])
    }
  }

  const loadAll = useCallback(
    async (forceRefresh = false) => {
      setLoadError('')
      if (forceRefresh) invalidateAll()
      try {
        const [c, p, a, r] = await Promise.all([
          getCarriers(true),
          getPorts(true),
          getAgents(true),
          getReference(true),
        ])
        setCarriers(c)
        setPorts(p)
        setAgents(a)
        setRefData(r)
      } catch (err: any) {
        setLoadError(err.message || 'Unable to load master data.')
      } finally {
        setLoading(false)
      }
    },
    [getCarriers, getPorts, getAgents, getReference, invalidateAll]
  )

  useEffect(() => {
    loadAll(false)
  }, [loadAll])

  const addCarrier = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest('/api/v1/masters/carriers', { method: 'POST', body: JSON.stringify(newCarrier) })
      setNewCarrier({ name: '', scac_code: '' })
      setMsg('Carrier added.')
      notify('Carrier added.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to add carrier.')
    } finally {
      setSubmitting(false)
    }
  }

  const saveCarrier = async () => {
    if (!editCarrier) return
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest(`/api/v1/masters/carriers/${editCarrier.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editCarrier.name,
          scac_code: editCarrier.scac_code || '',
          notes: editCarrier.notes || '',
        }),
      })
      setEditCarrier(null)
      setMsg('Carrier updated.')
      notify('Carrier updated.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to update carrier.')
    } finally {
      setSubmitting(false)
    }
  }

  const addPort = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest('/api/v1/masters/ports', { method: 'POST', body: JSON.stringify(newPort) })
      setNewPort({ name: '', country: '', unlocode: '', location_type: 'SEAPORT' })
      setMsg('Port added to shared master.')
      notify('Port added.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to add port.')
    } finally {
      setSubmitting(false)
    }
  }

  const savePort = async () => {
    if (!editPort) return
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest(`/api/v1/masters/ports/${editPort.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editPort.name,
          country: editPort.country,
          unlocode: editPort.unlocode || '',
          location_type: editPort.location_type,
          notes: editPort.notes || '',
        }),
      })
      setEditPort(null)
      setMsg('Port updated.')
      notify('Port updated.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to update port.')
    } finally {
      setSubmitting(false)
    }
  }

  const addAgent = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest('/api/v1/masters/load-port-agents', { method: 'POST', body: JSON.stringify(newAgent) })
      setNewAgent({ name: '', country: '', contact_info: '', notes: '' })
      setMsg('Load port agent added.')
      notify('Load port agent added.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to add load port agent.')
    } finally {
      setSubmitting(false)
    }
  }

  const saveAgent = async () => {
    if (!editAgent) return
    setError(''); setMsg(''); setSubmitting(true)
    try {
      await apiRequest(`/api/v1/masters/load-port-agents/${editAgent.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editAgent.name,
          country: editAgent.country || '',
          contact_info: editAgent.contact_info || '',
          notes: editAgent.notes || '',
        }),
      })
      setEditAgent(null)
      setMsg('Load port agent updated.')
      notify('Agent updated.')
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to update agent.')
    } finally {
      setSubmitting(false)
    }
  }

  const executeToggleActive = async (kind: 'carriers' | 'ports' | 'load-port-agents', row: any) => {
    setError(''); setMsg(''); setToggleBusy(true)
    try {
      await apiRequest(`/api/v1/masters/${kind}/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !row.is_active }),
      })
      setToggleTarget(null)
      setMsg(`${row.name} ${row.is_active ? 'deactivated' : 'activated'}.`)
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to update status.')
    } finally {
      setToggleBusy(false)
    }
  }

  const verifyRow = async (kind: 'carriers' | 'ports', row: any) => {
    setError(''); setMsg('')
    try {
      await apiRequest(`/api/v1/masters/${kind}/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_verified: true }),
      })
      setMsg(`${row.name} marked as verified.`)
      await loadAll(true)
    } catch (err: any) {
      setError(err.message || 'Failed to verify record.')
    }
  }

  const q = search.trim().toLowerCase()
  const filteredCarriers = useMemo(
    () => (q ? carriers.filter((c) => c.name.toLowerCase().includes(q) || (c.scac_code || '').toLowerCase().includes(q)) : carriers),
    [carriers, q]
  )
  const filteredPorts = useMemo(
    () => (q ? ports.filter((p) => p.name.toLowerCase().includes(q) || p.country.toLowerCase().includes(q) || (p.unlocode || '').toLowerCase().includes(q)) : ports),
    [ports, q]
  )
  const filteredAgents = useMemo(
    () => (q ? agents.filter((a) => a.name.toLowerCase().includes(q) || (a.country || '').toLowerCase().includes(q) || (a.contact_info || '').toLowerCase().includes(q)) : agents),
    [agents, q]
  )

  const pagedCarriers = filteredCarriers.slice((page - 1) * pageSize, page * pageSize)
  const pagedPorts = filteredPorts.slice((page - 1) * pageSize, page * pageSize)
  const pagedAgents = filteredAgents.slice((page - 1) * pageSize, page * pageSize)

  const tabClass = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
      active ? 'bg-white text-brand-navy shadow-card' : 'text-slate-600 hover:text-brand-navy'
    }`

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Data Management"
        description="Centralized, configurable masters. Both POL and POD share the single Port Master."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Master data categories"
          onKeyDown={handleTabKeyDown}
          className="flex flex-wrap gap-1 rounded-md bg-surface-muted p-1"
        >
          <button role="tab" type="button" aria-selected={tab === 'carriers'} onClick={() => selectTab('carriers')} className={tabClass(tab === 'carriers')}>
            Carriers ({carriers.length})
          </button>
          <button role="tab" type="button" aria-selected={tab === 'ports'} onClick={() => selectTab('ports')} className={tabClass(tab === 'ports')}>
            Ports ({ports.length})
          </button>
          <button role="tab" type="button" aria-selected={tab === 'agents'} onClick={() => selectTab('agents')} className={tabClass(tab === 'agents')}>
            Load Port Agents ({agents.length})
          </button>
          <button role="tab" type="button" aria-selected={tab === 'reference'} onClick={() => selectTab('reference')} className={tabClass(tab === 'reference')}>
            Equipment / Charges / Other
          </button>
        </div>
        {tab !== 'reference' && (
          <div className="w-full sm:w-64">
            <label htmlFor={`${uid}-search`} className="sr-only">Search master records</label>
            <input
              id={`${uid}-search`}
              type="text"
              placeholder="Search master..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              className="input-field"
            />
          </div>
        )}
      </div>

      {loadError && <ErrorState message={loadError} onRetry={() => loadAll(true)} />}
      {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}
      {msg && <Alert tone="ok" onDismiss={() => setMsg('')}>{msg}</Alert>}

      {loading ? (
        <LoadingState label="Loading master data..." rows={6} />
      ) : (
        <>
          {tab === 'carriers' && (
            <div role="tabpanel" className="space-y-4">
              {canWrite && (
                <form onSubmit={addCarrier} className="card flex flex-wrap items-end gap-2 p-3.5">
                  <div>
                    <label htmlFor={`${uid}-cn`} className="mb-1 block text-xs font-medium text-slate-700">Carrier Name *</label>
                    <input id={`${uid}-cn`} required placeholder="Carrier name" className="input-field sm:w-64" value={newCarrier.name} onChange={(e) => setNewCarrier({ ...newCarrier, name: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-csc`} className="mb-1 block text-xs font-medium text-slate-700">SCAC</label>
                    <input id={`${uid}-csc`} placeholder="Optional" className="input-field font-code uppercase sm:w-32" value={newCarrier.scac_code} onChange={(e) => setNewCarrier({ ...newCarrier, scac_code: e.target.value.toUpperCase() })} />
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary">
                    {submitting ? 'Adding...' : 'Add Carrier'}
                  </button>
                </form>
              )}
              <div className="card overflow-hidden">
                {filteredCarriers.length === 0 ? (
                  <EmptyState title="No matching carriers" description="Try clearing the search query." />
                ) : (
                  <>
                    <div className="table-scroll">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-surface-line bg-surface text-slate-700">
                          <tr>
                            <th scope="col" className="px-3 py-2 font-semibold">Carrier Name</th>
                            <th scope="col" className="px-3 py-2 font-semibold">SCAC</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Reconciliation Notes</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                            {canWrite && <th scope="col" className="px-3 py-2 text-right font-semibold">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-muted">
                          {pagedCarriers.map((c) => {
                            const editing = editCarrier?.id === c.id
                            return (
                              <tr key={c.id} className="transition-colors hover:bg-surface">
                                <td className="px-3 py-2 font-semibold text-brand-navy">
                                  {editing ? (
                                    <input aria-label="Edit carrier name" className="input-field h-8 py-0 text-xs" value={editCarrier.name} onChange={(e) => setEditCarrier({ ...editCarrier, name: e.target.value })} />
                                  ) : c.name}
                                </td>
                                <td className="font-code px-3 py-2 text-slate-700">
                                  {editing ? (
                                    <input aria-label="Edit SCAC code" className="input-field font-code h-8 w-24 py-0 text-xs uppercase" value={editCarrier.scac_code || ''} onChange={(e) => setEditCarrier({ ...editCarrier, scac_code: e.target.value.toUpperCase() })} />
                                  ) : (c.scac_code || '—')}
                                </td>
                                <td className="break-words px-3 py-2 font-medium text-status-warnText">
                                  {editing ? (
                                    <input aria-label="Edit carrier notes" className="input-field h-8 py-0 text-xs" value={editCarrier.notes || ''} onChange={(e) => setEditCarrier({ ...editCarrier, notes: e.target.value })} />
                                  ) : (c.notes || (c.is_verified ? '' : 'Pending review'))}
                                </td>
                                <td className="px-3 py-2">
                                  <div className="flex flex-nowrap items-center gap-1.5">
                                    <StatusBadge status={c.is_active ? 'ACTIVE' : 'INACTIVE'} />
                                    {!c.is_verified && <StatusBadge status="UNVERIFIED" />}
                                  </div>
                                </td>
                                {canWrite && (
                                  <td className="px-3 py-2 text-right">
                                    {editing ? (
                                      <div className="flex justify-end gap-2">
                                        <button type="button" disabled={submitting} onClick={saveCarrier} className="btn-primary btn-sm">Save</button>
                                        <button type="button" onClick={() => setEditCarrier(null)} className="btn-secondary btn-sm">Cancel</button>
                                      </div>
                                    ) : (
                                      <div className="flex justify-end gap-3">
                                        <button type="button" onClick={() => setEditCarrier({ ...c })} className="link-action">Edit</button>
                                        {!c.is_verified && (
                                          <button type="button" onClick={() => verifyRow('carriers', c)} className="link-success">Verify</button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            c.is_active
                                              ? setToggleTarget({ kind: 'carriers', row: c })
                                              : executeToggleActive('carriers', c)
                                          }
                                          className="link-action"
                                        >
                                          {c.is_active ? 'Deactivate' : 'Activate'}
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination page={page} pageSize={pageSize} total={filteredCarriers.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'ports' && (
            <div role="tabpanel" className="space-y-4">
              {canWrite && (
                <form onSubmit={addPort} className="card flex flex-wrap items-end gap-2 p-3.5">
                  <div>
                    <label htmlFor={`${uid}-pn`} className="mb-1 block text-xs font-medium text-slate-700">Port Name *</label>
                    <input id={`${uid}-pn`} required placeholder="Port name" className="input-field sm:w-52" value={newPort.name} onChange={(e) => setNewPort({ ...newPort, name: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-pc`} className="mb-1 block text-xs font-medium text-slate-700">Country *</label>
                    <input id={`${uid}-pc`} required placeholder="Country" className="input-field sm:w-40" value={newPort.country} onChange={(e) => setNewPort({ ...newPort, country: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-pu`} className="mb-1 block text-xs font-medium text-slate-700">UN/LOCODE</label>
                    <input id={`${uid}-pu`} placeholder="AEJEA" maxLength={5} className="input-field font-code uppercase sm:w-28" value={newPort.unlocode} onChange={(e) => setNewPort({ ...newPort, unlocode: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-pt`} className="mb-1 block text-xs font-medium text-slate-700">Type</label>
                    <select id={`${uid}-pt`} className="input-field sm:w-44" value={newPort.location_type} onChange={(e) => setNewPort({ ...newPort, location_type: e.target.value })}>
                      <option value="SEAPORT">Seaport</option>
                      <option value="INLAND_ICD">Inland / ICD</option>
                      <option value="COMBINED_COMPLEX">Combined Complex</option>
                    </select>
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary">
                    {submitting ? 'Adding...' : 'Add Port'}
                  </button>
                </form>
              )}
              <div className="card overflow-hidden">
                {filteredPorts.length === 0 ? (
                  <EmptyState title="No matching ports" description="Try clearing the search query." />
                ) : (
                  <>
                    <div className="table-scroll">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-surface-line bg-surface text-slate-700">
                          <tr>
                            <th scope="col" className="px-3 py-2 font-semibold">Port</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Country</th>
                            <th scope="col" className="px-3 py-2 font-semibold">UN/LOCODE</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Type</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Notes</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                            {canWrite && <th scope="col" className="px-3 py-2 text-right font-semibold">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-muted">
                          {pagedPorts.map((p) => {
                            const editing = editPort?.id === p.id
                            return (
                              <tr key={p.id} className="transition-colors hover:bg-surface">
                                <td className="px-3 py-2 font-semibold text-brand-navy">
                                  {editing ? (
                                    <input aria-label="Edit port name" className="input-field h-8 py-0 text-xs" value={editPort.name} onChange={(e) => setEditPort({ ...editPort, name: e.target.value })} />
                                  ) : p.name}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {editing ? (
                                    <input aria-label="Edit port country" className="input-field h-8 py-0 text-xs" value={editPort.country} onChange={(e) => setEditPort({ ...editPort, country: e.target.value })} />
                                  ) : p.country}
                                </td>
                                <td className="font-code px-3 py-2 text-slate-700">
                                  {editing ? (
                                    <input aria-label="Edit UN/LOCODE" maxLength={5} className="input-field font-code h-8 w-24 py-0 text-xs uppercase" value={editPort.unlocode || ''} onChange={(e) => setEditPort({ ...editPort, unlocode: e.target.value.toUpperCase() })} />
                                  ) : (p.unlocode || '—')}
                                </td>
                                <td className="font-code px-3 py-2 text-slate-600">
                                  {editing ? (
                                    <select aria-label="Edit port type" className="input-field h-8 py-0 text-xs" value={editPort.location_type} onChange={(e) => setEditPort({ ...editPort, location_type: e.target.value })}>
                                      <option value="SEAPORT">SEAPORT</option>
                                      <option value="INLAND_ICD">INLAND_ICD</option>
                                      <option value="COMBINED_COMPLEX">COMBINED_COMPLEX</option>
                                    </select>
                                  ) : p.location_type}
                                </td>
                                <td className="break-words px-3 py-2 font-medium text-status-warnText">
                                  {editing ? (
                                    <input aria-label="Edit port notes" className="input-field h-8 py-0 text-xs" value={editPort.notes || ''} onChange={(e) => setEditPort({ ...editPort, notes: e.target.value })} />
                                  ) : (p.notes || '')}
                                </td>
                                <td className="px-3 py-2">
                                  <StatusBadge status={p.is_active ? 'ACTIVE' : 'INACTIVE'} />
                                </td>
                                {canWrite && (
                                  <td className="px-3 py-2 text-right">
                                    {editing ? (
                                      <div className="flex justify-end gap-2">
                                        <button type="button" disabled={submitting} onClick={savePort} className="btn-primary btn-sm">Save</button>
                                        <button type="button" onClick={() => setEditPort(null)} className="btn-secondary btn-sm">Cancel</button>
                                      </div>
                                    ) : (
                                      <div className="flex justify-end gap-3">
                                        <button type="button" onClick={() => setEditPort({ ...p })} className="link-action">Edit</button>
                                        {!p.is_verified && (
                                          <button type="button" onClick={() => verifyRow('ports', p)} className="link-success">Verify</button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            p.is_active
                                              ? setToggleTarget({ kind: 'ports', row: p })
                                              : executeToggleActive('ports', p)
                                          }
                                          className="link-action"
                                        >
                                          {p.is_active ? 'Deactivate' : 'Activate'}
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination page={page} pageSize={pageSize} total={filteredPorts.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'agents' && (
            <div role="tabpanel" className="space-y-4">
              {canWrite && (
                <form onSubmit={addAgent} className="card flex flex-wrap items-end gap-2 p-3.5">
                  <div>
                    <label htmlFor={`${uid}-an`} className="mb-1 block text-xs font-medium text-slate-700">Agent Name *</label>
                    <input id={`${uid}-an`} required placeholder="Agent name" className="input-field sm:w-56" value={newAgent.name} onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-ac`} className="mb-1 block text-xs font-medium text-slate-700">Country</label>
                    <input id={`${uid}-ac`} placeholder="Optional" className="input-field sm:w-36" value={newAgent.country} onChange={(e) => setNewAgent({ ...newAgent, country: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-ai`} className="mb-1 block text-xs font-medium text-slate-700">Contact Info</label>
                    <input id={`${uid}-ai`} placeholder="Email / Phone" className="input-field sm:w-52" value={newAgent.contact_info} onChange={(e) => setNewAgent({ ...newAgent, contact_info: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-ant`} className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
                    <input id={`${uid}-ant`} placeholder="Optional" className="input-field sm:w-44" value={newAgent.notes} onChange={(e) => setNewAgent({ ...newAgent, notes: e.target.value })} />
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary">
                    {submitting ? 'Adding...' : 'Add Agent'}
                  </button>
                </form>
              )}
              <div className="card overflow-hidden">
                {filteredAgents.length === 0 ? (
                  <EmptyState title="No load port agents found" description={q ? 'Try clearing the search query.' : 'Add your first load port agent above.'} />
                ) : (
                  <>
                    <div className="table-scroll">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-surface-line bg-surface text-slate-700">
                          <tr>
                            <th scope="col" className="px-3 py-2 font-semibold">Agent Name</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Country</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Contact Info</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Notes</th>
                            <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                            {canWrite && <th scope="col" className="px-3 py-2 text-right font-semibold">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-muted">
                          {pagedAgents.map((a) => {
                            const editing = editAgent?.id === a.id
                            return (
                              <tr key={a.id} className="transition-colors hover:bg-surface">
                                <td className="px-3 py-2 font-semibold text-brand-navy">
                                  {editing ? (
                                    <input aria-label="Edit agent name" className="input-field h-8 py-0 text-xs" value={editAgent.name} onChange={(e) => setEditAgent({ ...editAgent, name: e.target.value })} />
                                  ) : a.name}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {editing ? (
                                    <input aria-label="Edit agent country" className="input-field h-8 py-0 text-xs" value={editAgent.country || ''} onChange={(e) => setEditAgent({ ...editAgent, country: e.target.value })} />
                                  ) : (a.country || '—')}
                                </td>
                                <td className="break-words px-3 py-2 text-slate-700">
                                  {editing ? (
                                    <input aria-label="Edit agent contact" className="input-field h-8 py-0 text-xs" value={editAgent.contact_info || ''} onChange={(e) => setEditAgent({ ...editAgent, contact_info: e.target.value })} />
                                  ) : (a.contact_info || '—')}
                                </td>
                                <td className="break-words px-3 py-2 text-slate-600">
                                  {editing ? (
                                    <input aria-label="Edit agent notes" className="input-field h-8 py-0 text-xs" value={editAgent.notes || ''} onChange={(e) => setEditAgent({ ...editAgent, notes: e.target.value })} />
                                  ) : (a.notes || '')}
                                </td>
                                <td className="px-3 py-2">
                                  <StatusBadge status={a.is_active ? 'ACTIVE' : 'INACTIVE'} />
                                </td>
                                {canWrite && (
                                  <td className="px-3 py-2 text-right">
                                    {editing ? (
                                      <div className="flex justify-end gap-2">
                                        <button type="button" disabled={submitting} onClick={saveAgent} className="btn-primary btn-sm">Save</button>
                                        <button type="button" onClick={() => setEditAgent(null)} className="btn-secondary btn-sm">Cancel</button>
                                      </div>
                                    ) : (
                                      <div className="flex justify-end gap-3">
                                        <button type="button" onClick={() => setEditAgent({ ...a })} className="link-action">Edit</button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            a.is_active
                                              ? setToggleTarget({ kind: 'load-port-agents', row: a })
                                              : executeToggleActive('load-port-agents', a)
                                          }
                                          className="link-action"
                                        >
                                          {a.is_active ? 'Deactivate' : 'Activate'}
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination page={page} pageSize={pageSize} total={filteredAgents.length} onPageChange={setPage} onPageSizeChange={setPageSize} />
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'reference' && refData && (
            <div role="tabpanel">
              <ReferenceMastersTab
                refData={refData}
                canWrite={canWrite}
                onReload={() => loadAll(true)}
                onMessage={(m) => {
                  setMsg(m)
                  if (m) notify(m)
                }}
                onError={setError}
              />
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!toggleTarget}
        title="Deactivate Master Record"
        description={toggleTarget ? `Deactivate "${toggleTarget.row.name}"? It will be hidden from new rate entry dropdowns while historical rates keep their reference.` : ''}
        confirmLabel="Deactivate"
        tone="danger"
        loading={toggleBusy}
        onConfirm={() => toggleTarget && executeToggleActive(toggleTarget.kind, toggleTarget.row)}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  )
}
