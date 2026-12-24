import React, { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ReferenceMastersTab } from '../components/ReferenceMastersTab'

export function MastersPage() {
  const { hasPerm } = useAuth()
  const canWrite = hasPerm('master:write')
  const [tab, setTab] = useState<'carriers' | 'ports' | 'agents' | 'reference'>('carriers')
  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [agents, setAgents] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const [newCarrier, setNewCarrier] = useState({ name: '', scac_code: '' })
  const [newPort, setNewPort] = useState({ name: '', country: '', unlocode: '', location_type: 'SEAPORT' })
  const [newAgent, setNewAgent] = useState({ name: '', country: '', contact_info: '', notes: '' })

  const loadAll = async () => {
    const [c, p, a, r] = await Promise.all([
      apiRequest('/api/v1/masters/carriers?include_inactive=true'),
      apiRequest('/api/v1/masters/ports?include_inactive=true'),
      apiRequest('/api/v1/masters/load-port-agents?include_inactive=true'),
      apiRequest('/api/v1/masters/reference?include_inactive=true'),
    ])
    setCarriers(c)
    setPorts(p)
    setAgents(a)
    setRefData(r)
  }

  useEffect(() => {
    loadAll()
  }, [])

  const addCarrier = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await apiRequest('/api/v1/masters/carriers', { method: 'POST', body: JSON.stringify(newCarrier) })
      setNewCarrier({ name: '', scac_code: '' })
      setMsg('Carrier added.')
      loadAll()
    } catch (err: any) { setError(err.message) }
  }

  const addPort = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await apiRequest('/api/v1/masters/ports', { method: 'POST', body: JSON.stringify(newPort) })
      setNewPort({ name: '', country: '', unlocode: '', location_type: 'SEAPORT' })
      setMsg('Port added to shared master.')
      loadAll()
    } catch (err: any) { setError(err.message) }
  }

  const addAgent = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await apiRequest('/api/v1/masters/load-port-agents', { method: 'POST', body: JSON.stringify(newAgent) })
      setNewAgent({ name: '', country: '', contact_info: '', notes: '' })
      setMsg('Load port agent added.')
      loadAll()
    } catch (err: any) { setError(err.message) }
  }

  const toggleActive = async (kind: 'carriers' | 'ports' | 'load-port-agents', row: any) => {
    await apiRequest(`/api/v1/masters/${kind}/${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !row.is_active }),
    })
    loadAll()
  }

  const verifyRow = async (kind: 'carriers' | 'ports', row: any) => {
    await apiRequest(`/api/v1/masters/${kind}/${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_verified: true }),
    })
    loadAll()
  }

  const q = search.trim().toLowerCase()
  const filteredCarriers = q ? carriers.filter((c) => c.name.toLowerCase().includes(q) || (c.scac_code || '').toLowerCase().includes(q)) : carriers
  const filteredPorts = q ? ports.filter((p) => p.name.toLowerCase().includes(q) || p.country.toLowerCase().includes(q) || (p.unlocode || '').toLowerCase().includes(q)) : ports
  const filteredAgents = q ? agents.filter((a) => a.name.toLowerCase().includes(q) || (a.country || '').toLowerCase().includes(q) || (a.contact_info || '').toLowerCase().includes(q)) : agents

  const tabClass = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
      active ? 'bg-white text-brand-navy shadow-card' : 'text-slate-600 hover:text-brand-navy'
    }`

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Master Data Management</h1>
        <p className="text-xs font-medium text-slate-600">
          Centralized, configurable masters. Both POL and POD share the single Port Master.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-md bg-surface-muted p-1">
          <button type="button" onClick={() => setTab('carriers')} className={tabClass(tab === 'carriers')}>
            Carriers ({carriers.length})
          </button>
          <button type="button" onClick={() => setTab('ports')} className={tabClass(tab === 'ports')}>
            Ports ({ports.length})
          </button>
          <button type="button" onClick={() => setTab('agents')} className={tabClass(tab === 'agents')}>
            Load Port Agents ({agents.length})
          </button>
          <button type="button" onClick={() => setTab('reference')} className={tabClass(tab === 'reference')}>
            Equipment / Charges / Other
          </button>
        </div>
        {tab !== 'reference' && (
          <input
            type="text"
            placeholder="Search master..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field w-full sm:w-64"
          />
        )}
      </div>

      {error && <div className="alert-err">{error}</div>}
      {msg && <div className="alert-ok">{msg}</div>}

      {tab === 'carriers' && (
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={addCarrier} className="card flex flex-wrap gap-2 p-3">
              <input required placeholder="Carrier name" className="input-field sm:w-64" value={newCarrier.name} onChange={(e) => setNewCarrier({ ...newCarrier, name: e.target.value })} />
              <input placeholder="SCAC (optional)" className="input-field font-code sm:w-36" value={newCarrier.scac_code} onChange={(e) => setNewCarrier({ ...newCarrier, scac_code: e.target.value })} />
              <button type="submit" className="btn-primary">Add Carrier</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line bg-surface text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Carrier Name</th>
                  <th className="px-3 py-2 font-semibold">SCAC</th>
                  <th className="px-3 py-2 font-semibold">Reconciliation Notes</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {filteredCarriers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-semibold text-brand-navy">{c.name}</td>
                    <td className="font-code px-3 py-2 text-slate-700">{c.scac_code || '-'}</td>
                    <td className="break-words px-3 py-2 font-medium text-status-warnText">
                      {c.notes || (c.is_verified ? '' : 'Pending review')}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <span className={c.is_active ? 'badge-ok' : 'badge-muted'}>
                          {c.is_active ? 'Active' : 'Inactive'}
                        </span>
                        {!c.is_verified && <span className="badge-warn">Unverified</span>}
                      </div>
                    </td>
                    {canWrite && (
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-3">
                          {!c.is_verified && (
                            <button type="button" onClick={() => verifyRow('carriers', c)} className="shrink-0 whitespace-nowrap font-semibold text-status-okText hover:underline">
                              Mark Verified
                            </button>
                          )}
                          <button type="button" onClick={() => toggleActive('carriers', c)} className="shrink-0 whitespace-nowrap font-medium text-brand-navy hover:underline">
                            {c.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ports' && (
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={addPort} className="card flex flex-wrap gap-2 p-3">
              <input required placeholder="Port name" className="input-field sm:w-52" value={newPort.name} onChange={(e) => setNewPort({ ...newPort, name: e.target.value })} />
              <input required placeholder="Country" className="input-field sm:w-40" value={newPort.country} onChange={(e) => setNewPort({ ...newPort, country: e.target.value })} />
              <input placeholder="UN/LOCODE" maxLength={5} className="input-field font-code uppercase sm:w-32" value={newPort.unlocode} onChange={(e) => setNewPort({ ...newPort, unlocode: e.target.value.toUpperCase() })} />
              <select className="input-field sm:w-44" value={newPort.location_type} onChange={(e) => setNewPort({ ...newPort, location_type: e.target.value })}>
                <option value="SEAPORT">Seaport</option>
                <option value="INLAND_ICD">Inland / ICD</option>
                <option value="COMBINED_COMPLEX">Combined Complex</option>
              </select>
              <button type="submit" className="btn-primary">Add Port</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line bg-surface text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Port</th>
                  <th className="px-3 py-2 font-semibold">Country</th>
                  <th className="px-3 py-2 font-semibold">UN/LOCODE</th>
                  <th className="px-3 py-2 font-semibold">Type</th>
                  <th className="px-3 py-2 font-semibold">Notes</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {filteredPorts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-semibold text-brand-navy">{p.name}</td>
                    <td className="px-3 py-2 text-slate-700">{p.country}</td>
                    <td className="font-code px-3 py-2 text-slate-700">{p.unlocode || '-'}</td>
                    <td className="font-code px-3 py-2 text-slate-600">{p.location_type}</td>
                    <td className="break-words px-3 py-2 font-medium text-status-warnText">{p.notes || ''}</td>
                    <td className="px-3 py-2">
                      <span className={p.is_active ? 'badge-ok' : 'badge-muted'}>
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canWrite && (
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-3">
                          {!p.is_verified && (
                            <button type="button" onClick={() => verifyRow('ports', p)} className="shrink-0 whitespace-nowrap font-semibold text-status-okText hover:underline">
                              Verify
                            </button>
                          )}
                          <button type="button" onClick={() => toggleActive('ports', p)} className="shrink-0 whitespace-nowrap font-medium text-brand-navy hover:underline">
                            {p.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'agents' && (
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={addAgent} className="card flex flex-wrap gap-2 p-3">
              <input required placeholder="Agent name *" className="input-field sm:w-60" value={newAgent.name} onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })} />
              <input placeholder="Country (optional)" className="input-field sm:w-40" value={newAgent.country} onChange={(e) => setNewAgent({ ...newAgent, country: e.target.value })} />
              <input placeholder="Contact / Email / Phone" className="input-field sm:w-56" value={newAgent.contact_info} onChange={(e) => setNewAgent({ ...newAgent, contact_info: e.target.value })} />
              <input placeholder="Notes (optional)" className="input-field sm:w-52" value={newAgent.notes} onChange={(e) => setNewAgent({ ...newAgent, notes: e.target.value })} />
              <button type="submit" className="btn-primary">Add Agent</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line bg-surface text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Agent Name</th>
                  <th className="px-3 py-2 font-semibold">Country</th>
                  <th className="px-3 py-2 font-semibold">Contact Info</th>
                  <th className="px-3 py-2 font-semibold">Notes</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {filteredAgents.length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5} className="px-3 py-6 text-center font-medium text-slate-500">
                      No load port agents configured yet.
                    </td>
                  </tr>
                ) : (
                  filteredAgents.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-semibold text-brand-navy">{a.name}</td>
                      <td className="px-3 py-2 text-slate-700">{a.country || '-'}</td>
                      <td className="break-words px-3 py-2 text-slate-700">{a.contact_info || '-'}</td>
                      <td className="break-words px-3 py-2 text-slate-600">{a.notes || ''}</td>
                      <td className="px-3 py-2">
                        <span className={a.is_active ? 'badge-ok' : 'badge-muted'}>
                          {a.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => toggleActive('load-port-agents', a)} className="shrink-0 whitespace-nowrap font-medium text-brand-navy hover:underline">
                            {a.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reference' && refData && (
        <ReferenceMastersTab
          refData={refData}
          canWrite={canWrite}
          onReload={loadAll}
          onMessage={setMsg}
          onError={setError}
        />
      )}
    </div>
  )
}
