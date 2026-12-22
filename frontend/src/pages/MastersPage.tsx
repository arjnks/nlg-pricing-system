import React, { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'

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
      apiRequest('/api/v1/masters/reference'),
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Master Data Management</h1>
        <p className="text-xs text-slate-500">Centralized, configurable masters. Both POL and POD share the single Port Master.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-md bg-slate-200 p-1 text-xs font-medium">
          <button type="button" onClick={() => setTab('carriers')} className={`rounded px-3 py-1.5 ${tab === 'carriers' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600'}`}>Carriers ({carriers.length})</button>
          <button type="button" onClick={() => setTab('ports')} className={`rounded px-3 py-1.5 ${tab === 'ports' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600'}`}>Ports ({ports.length})</button>
          <button type="button" onClick={() => setTab('agents')} className={`rounded px-3 py-1.5 ${tab === 'agents' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600'}`}>Load Port Agents ({agents.length})</button>
          <button type="button" onClick={() => setTab('reference')} className={`rounded px-3 py-1.5 ${tab === 'reference' ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-600'}`}>Equipment / Charges / Other</button>
        </div>
        {tab !== 'reference' && (
          <input type="text" placeholder="Search master..." value={search} onChange={(e) => setSearch(e.target.value)} className="input-field w-64" />
        )}
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      {msg && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{msg}</div>}

      {tab === 'carriers' && (
        <div className="space-y-4">
          {canWrite && (
            <form onSubmit={addCarrier} className="card flex flex-wrap gap-2 p-3">
              <input required placeholder="Carrier name" className="input-field w-64" value={newCarrier.name} onChange={(e) => setNewCarrier({ ...newCarrier, name: e.target.value })} />
              <input placeholder="SCAC (optional)" className="input-field w-36" value={newCarrier.scac_code} onChange={(e) => setNewCarrier({ ...newCarrier, scac_code: e.target.value })} />
              <button type="submit" className="btn-primary">Add Carrier</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Carrier Name</th>
                  <th className="px-3 py-2">SCAC</th>
                  <th className="px-3 py-2">Reconciliation Notes</th>
                  <th className="px-3 py-2">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCarriers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-medium text-brand-navy">{c.name}</td>
                    <td className="px-3 py-2">{c.scac_code || '-'}</td>
                    <td className="px-3 py-2 text-amber-800">{c.notes || (c.is_verified ? '' : 'Pending review')}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                      {!c.is_verified && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">Unverified</span>}
                    </td>
                    {canWrite && (
                      <td className="px-3 py-2 text-right space-x-2">
                        {!c.is_verified && <button type="button" onClick={() => verifyRow('carriers', c)} className="text-emerald-700 hover:underline">Mark Verified</button>}
                        <button type="button" onClick={() => toggleActive('carriers', c)} className="text-brand-navy hover:underline">{c.is_active ? 'Deactivate' : 'Activate'}</button>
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
              <input required placeholder="Port name" className="input-field w-52" value={newPort.name} onChange={(e) => setNewPort({ ...newPort, name: e.target.value })} />
              <input required placeholder="Country" className="input-field w-40" value={newPort.country} onChange={(e) => setNewPort({ ...newPort, country: e.target.value })} />
              <input placeholder="UN/LOCODE" maxLength={5} className="input-field w-28" value={newPort.unlocode} onChange={(e) => setNewPort({ ...newPort, unlocode: e.target.value })} />
              <select className="input-field w-40" value={newPort.location_type} onChange={(e) => setNewPort({ ...newPort, location_type: e.target.value })}>
                <option value="SEAPORT">Seaport</option>
                <option value="INLAND_ICD">Inland / ICD</option>
                <option value="COMBINED_COMPLEX">Combined Complex</option>
              </select>
              <button type="submit" className="btn-primary">Add Port</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Port</th>
                  <th className="px-3 py-2">Country</th>
                  <th className="px-3 py-2">UN/LOCODE</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Notes</th>
                  <th className="px-3 py-2">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPorts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-medium text-brand-navy">{p.name}</td>
                    <td className="px-3 py-2">{p.country}</td>
                    <td className="px-3 py-2 tabular-nums">{p.unlocode || '-'}</td>
                    <td className="px-3 py-2">{p.location_type}</td>
                    <td className="px-3 py-2 text-amber-800">{p.notes || ''}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${p.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canWrite && (
                      <td className="px-3 py-2 text-right space-x-2">
                        {!p.is_verified && <button type="button" onClick={() => verifyRow('ports', p)} className="text-emerald-700 hover:underline">Verify</button>}
                        <button type="button" onClick={() => toggleActive('ports', p)} className="text-brand-navy hover:underline">{p.is_active ? 'Deactivate' : 'Activate'}</button>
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
              <input required placeholder="Agent name *" className="input-field w-60" value={newAgent.name} onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })} />
              <input placeholder="Country (optional)" className="input-field w-40" value={newAgent.country} onChange={(e) => setNewAgent({ ...newAgent, country: e.target.value })} />
              <input placeholder="Contact / Email / Phone" className="input-field w-56" value={newAgent.contact_info} onChange={(e) => setNewAgent({ ...newAgent, contact_info: e.target.value })} />
              <input placeholder="Notes (optional)" className="input-field w-52" value={newAgent.notes} onChange={(e) => setNewAgent({ ...newAgent, notes: e.target.value })} />
              <button type="submit" className="btn-primary">Add Agent</button>
            </form>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Agent Name</th>
                  <th className="px-3 py-2">Country</th>
                  <th className="px-3 py-2">Contact Info</th>
                  <th className="px-3 py-2">Notes</th>
                  <th className="px-3 py-2">Status</th>
                  {canWrite && <th className="px-3 py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAgents.length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5} className="px-3 py-6 text-center text-slate-500">
                      No load port agents configured yet.
                    </td>
                  </tr>
                ) : (
                  filteredAgents.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-medium text-brand-navy">{a.name}</td>
                      <td className="px-3 py-2">{a.country || '-'}</td>
                      <td className="px-3 py-2">{a.contact_info || '-'}</td>
                      <td className="px-3 py-2 text-slate-600">{a.notes || ''}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${a.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                          {a.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => toggleActive('load-port-agents', a)} className="text-brand-navy hover:underline">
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">Equipment Types ({refData.equipment_types.length})</h2>
            <ul className="divide-y divide-slate-100 text-xs">
              {refData.equipment_types.map((e: any) => (
                <li key={e.id} className="flex justify-between py-1.5"><span className="font-medium">{e.display_name}</span><span className="text-slate-500">{e.code} ({e.teu_factor} TEU)</span></li>
              ))}
            </ul>
          </div>
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">Charge Types ({refData.charge_types.length})</h2>
            <ul className="divide-y divide-slate-100 text-xs">
              {refData.charge_types.map((c: any) => (
                <li key={c.id} className="flex justify-between py-1.5">
                  <span className="font-medium">{c.name} ({c.code})</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">Basis: {c.default_basis}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">Commodities</h2>
            <ul className="divide-y divide-slate-100 text-xs">
              {refData.commodities.map((c: any) => (
                <li key={c.id} className="flex justify-between py-1.5">
                  <span className="font-medium">{c.name}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] ${c.is_restricted ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{c.is_restricted ? 'Restricted' : 'Unrestricted'}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold text-brand-navy">Rate Categories & Currencies</h2>
            <div className="space-y-3 text-xs">
              <div>{refData.rate_categories.map((rc: any) => <span key={rc.id} className="mr-1.5 inline-block rounded bg-slate-100 px-2 py-1">{rc.name}</span>)}</div>
              <div>{refData.currencies.map((cu: any) => <span key={cu.code} className="mr-1.5 inline-block rounded bg-brand-navy/10 px-2 py-1 font-semibold text-brand-navy">{cu.code} ({cu.name})</span>)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
