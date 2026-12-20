import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { GitBranch, Search } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { SearchableSelect } from '../components/SearchableSelect'

export function RateHistoryPage() {
  const { hasPerm } = useAuth()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice || ''
  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)

  const [carrierId, setCarrierId] = useState('')
  const [polId, setPolId] = useState('')
  const [podId, setPodId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [chain, setChain] = useState<any>(null)

  useEffect(() => {
    Promise.all([
      apiRequest('/api/v1/masters/carriers'),
      apiRequest('/api/v1/masters/ports'),
      apiRequest('/api/v1/masters/reference'),
    ]).then(([c, p, r]) => {
      setCarriers(c)
      setPorts(p)
      setRefData(r)
    })
    fetchHistory()
  }, [])

  const fetchHistory = async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (carrierId) qs.set('carrier_id', carrierId)
      if (polId) qs.set('pol_id', polId)
      if (podId) qs.set('pod_id', podId)
      if (equipmentId) qs.set('equipment_type_id', equipmentId)
      if (dateFrom) qs.set('date_from', dateFrom)
      if (dateTo) qs.set('date_to', dateTo)
      const data = await apiRequest(`/api/v1/rates/history?${qs.toString()}`)
      setItems(data.items || [])
    } finally {
      setLoading(false)
    }
  }

  const openChain = async (seriesId: string) => {
    const data = await apiRequest(`/api/v1/rates/${seriesId}`)
    setChain(data)
  }

  const basicAmount = (it: any) => {
    const b = (it.charges || []).find((c: any) => c.charge_code === 'BASIC')
    return b && b.effective_amount !== null ? `${b.currency_code} ${b.effective_amount}` : 'N/Q'
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Historical Rate Records & Revisions</h1>
        <p className="text-xs text-slate-500">Permanent append-only history across entry dates, validity windows, and carrier revisions.</p>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      <div className="card p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <SearchableSelect allowClear options={carriers.map((c) => ({ value: c.id, label: c.name }))} value={carrierId} onChange={setCarrierId} placeholder="All carriers" />
          <SearchableSelect allowClear options={ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country }))} value={polId} onChange={setPolId} placeholder="All POL" />
          <SearchableSelect allowClear options={ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country }))} value={podId} onChange={setPodId} placeholder="All POD" />
          <select className="input-field" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
            <option value="">All equipment</option>
            {refData?.equipment_types.map((e: any) => <option key={e.id} value={e.id}>{e.display_name}</option>)}
          </select>
          <input type="date" className="input-field" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <input type="date" className="input-field" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={fetchHistory} disabled={loading} className="btn-primary">
            <Search className="h-4 w-4" />
            {loading ? 'Loading...' : 'Filter History'}
          </button>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2.5">Entry Date</th>
              <th className="px-3 py-2.5">Carrier</th>
              <th className="px-3 py-2.5">Route</th>
              <th className="px-3 py-2.5">Equip</th>
              <th className="px-3 py-2.5">Category / Comm</th>
              <th className="px-3 py-2.5 text-right">Basic Freight</th>
              <th className="px-3 py-2.5">Validity</th>
              <th className="px-3 py-2.5">Status / Rev</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-500">No rate history records match the filters.</td></tr>
            ) : (
              items.map((it) => (
                <tr key={it.version_id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 tabular-nums">{it.entry_date}</td>
                  <td className="px-3 py-2 font-medium text-brand-navy">{it.carrier.name}</td>
                  <td className="px-3 py-2">{it.pol.name} → {it.pod.name}</td>
                  <td className="px-3 py-2">{it.equipment_type.display_name}</td>
                  <td className="px-3 py-2">
                    <div>{it.rate_category.name}</div>
                    {it.commodity.is_restricted && <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800">{it.commodity.name}</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{basicAmount(it)}</td>
                  <td className="px-3 py-2 tabular-nums">{it.effective_date} → {it.expiry_date}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${it.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                      {it.status} v{it.version_no}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openChain(it.series_id)} className="text-brand-navy hover:underline inline-flex items-center gap-1">
                        <GitBranch className="h-3.5 w-3.5" /> Chain
                      </button>
                      {hasPerm('rate:revise') && it.status === 'PUBLISHED' && (
                        <Link to={`/rates/new?revise=${it.series_id}`} className="text-brand-orange font-medium hover:underline">Revise</Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {chain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-brand-navy">Revision History Chain ({chain.version_count} versions)</h2>
              <button type="button" onClick={() => setChain(null)} className="btn-secondary">Close</button>
            </div>
            <div className="space-y-3">
              {chain.versions.map((v: any) => (
                <div key={v.version_id} className="rounded-md border border-slate-200 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-brand-navy">Version v{v.version_no} · {v.status}</span>
                    <span className="tabular-nums text-slate-500">Entered {v.entry_date} | Valid {v.effective_date} → {v.expiry_date}</span>
                  </div>
                  {v.revision_reason && <div className="mt-1 text-slate-700"><strong>Reason:</strong> {v.revision_reason}</div>}
                  {v.submitted_by && <div className="mt-0.5 text-slate-500">Submitted by: {v.submitted_by.full_name}</div>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(v.charges || []).filter((c: any) => c.effective_amount !== null).map((c: any) => (
                      <span key={c.charge_code} className="rounded bg-slate-100 px-2 py-0.5 tabular-nums">
                        {c.charge_code}: {c.currency_code} {c.effective_amount}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
