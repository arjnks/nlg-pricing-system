import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { GitBranch, Search, Trash2 } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getExpiryInfo } from '../lib/format'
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
  const [showArchived, setShowArchived] = useState(false)
  const [showDrafts, setShowDrafts] = useState(false)
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [chain, setChain] = useState<any>(null)
  const [archiveTarget, setArchiveTarget] = useState<any>(null)
  const [archiveReason, setArchiveReason] = useState('')
  const [archiveError, setArchiveError] = useState('')
  const [archiving, setArchiving] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')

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

  const fetchHistory = async (overrideShowArchived?: boolean, overrideShowDrafts?: boolean) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (carrierId) qs.set('carrier_id', carrierId)
      if (polId) qs.set('pol_id', polId)
      if (podId) qs.set('pod_id', podId)
      if (equipmentId) qs.set('equipment_type_id', equipmentId)
      if (dateFrom) qs.set('date_from', dateFrom)
      if (dateTo) qs.set('date_to', dateTo)
      const useArchived = overrideShowArchived !== undefined ? overrideShowArchived : showArchived
      const useDrafts = overrideShowDrafts !== undefined ? overrideShowDrafts : showDrafts
      if (useArchived) qs.set('include_archived', 'true')
      if (useDrafts) qs.set('include_drafts', 'true')
      const data = await apiRequest(`/api/v1/rates/history?${qs.toString()}`)
      setItems(data.items || [])
    } finally {
      setLoading(false)
    }
  }

  const handlePublishDraft = async (it: any) => {
    try {
      await apiRequest(`/api/v1/rates/versions/${it.version_id}/publish`, { method: 'POST' })
      setStatusMsg(`Published draft ${it.carrier.name} (${it.pol.name} -> ${it.pod.name}, v${it.version_no}).`)
      await fetchHistory()
    } catch (err: any) {
      setStatusMsg(err.message || 'Failed to publish draft')
    }
  }

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return
    if (!archiveReason.trim()) {
      setArchiveError('Enter a reason before removing this entry.')
      return
    }
    setArchiveError('')
    setArchiving(true)
    try {
      await apiRequest(`/api/v1/rates/versions/${archiveTarget.version_id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ reason: archiveReason.trim() }),
      })
      setStatusMsg(`Archived ${archiveTarget.carrier.name} (${archiveTarget.pol.name} -> ${archiveTarget.pod.name}, v${archiveTarget.version_no}). Removed from active views; audit trail preserved.`)
      setArchiveTarget(null)
      setArchiveReason('')
      await fetchHistory()
    } catch (err: any) {
      setArchiveError(err.message || 'Failed to archive entry')
    } finally {
      setArchiving(false)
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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Historical Rate Records & Revisions</h1>
        <p className="text-xs font-medium text-slate-600">
          Permanent append-only history across entry dates, validity windows, and carrier revisions.
        </p>
      </div>

      {(notice || statusMsg) && <div className="alert-ok">{statusMsg || notice}</div>}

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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-4">
            {(hasPerm('rate:create') || hasPerm('rate:revise')) && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={showDrafts}
                  onChange={(e) => {
                    setShowDrafts(e.target.checked)
                    fetchHistory(undefined, e.target.checked)
                  }}
                />
                Show drafts
              </label>
            )}
            {hasPerm('rate:archive') && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => {
                    setShowArchived(e.target.checked)
                    fetchHistory(e.target.checked, undefined)
                  }}
                />
                Show archived entries
              </label>
            )}
          </div>
          <button type="button" onClick={() => fetchHistory()} disabled={loading} className="btn-primary">
            <Search className="h-4 w-4 shrink-0" />
            {loading ? 'Loading...' : 'Filter History'}
          </button>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-line bg-surface text-slate-600">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Entry Date</th>
              <th className="px-3 py-2.5 font-semibold">Carrier</th>
              <th className="px-3 py-2.5 font-semibold">Route</th>
              <th className="px-3 py-2.5 font-semibold">Equip</th>
              <th className="px-3 py-2.5 font-semibold">Category / Comm</th>
              <th className="px-3 py-2.5 text-right font-semibold">Basic Freight</th>
              <th className="px-3 py-2.5 font-semibold">Validity</th>
              <th className="px-3 py-2.5 font-semibold">Status / Rev</th>
              <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-muted">
            {items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center font-medium text-slate-500">
                  No rate history records match the filters.
                </td>
              </tr>
            ) : (
              items.map((it) => {
                const exp = getExpiryInfo(it.expiry_date)
                const expCls = exp.tone === 'err' ? 'badge-err' : exp.tone === 'warn' ? 'badge-warn' : 'badge-ok'
                return (
                  <tr key={it.version_id} className="transition-colors hover:bg-surface">
                    <td className="font-code whitespace-nowrap px-3 py-2 text-slate-600">{it.entry_date}</td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-brand-navy">{it.carrier.name}</div>
                      {it.load_port_agent_name && (
                        <div className="break-words text-xs font-medium text-slate-500">Agent: {it.load_port_agent_name}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{it.pol.name} → {it.pod.name}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">{it.equipment_type.display_name}</td>
                    <td className="px-3 py-2">
                      <div className="text-slate-700">{it.rate_category.name}</div>
                      {it.commodity.is_restricted && <span className="badge-warn mt-1">{it.commodity.name}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                      {basicAmount(it)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-code whitespace-nowrap text-slate-700">{it.effective_date} → {it.expiry_date}</div>
                      {it.status === 'PUBLISHED' && exp.tone !== 'ok' && (
                        <span className={`${expCls} mt-1`}>{exp.label}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className={it.status === 'PUBLISHED' ? 'badge-ok' : 'badge-muted'}>
                        <span className="font-code">{it.status} v{it.version_no}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex flex-nowrap justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => openChain(it.series_id)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-brand-navy hover:underline"
                        >
                          <GitBranch className="h-3.5 w-3.5 shrink-0" /> Chain
                        </button>
                        {hasPerm('rate:revise') && it.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => handlePublishDraft(it)}
                            className="shrink-0 whitespace-nowrap font-semibold text-status-okText hover:underline"
                          >
                            Publish
                          </button>
                        )}
                        {hasPerm('rate:revise') && it.status === 'PUBLISHED' && (
                          <Link
                            to={`/rates/new?revise=${it.series_id}`}
                            className="shrink-0 whitespace-nowrap font-semibold text-brand-orangeDark hover:underline"
                          >
                            Revise
                          </Link>
                        )}
                        {hasPerm('rate:archive') && it.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setArchiveTarget(it)
                              setArchiveReason('')
                              setArchiveError('')
                            }}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-status-errText hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" /> Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {archiveTarget && (
        <div
          className="fade-group fixed inset-0 z-50 flex items-center justify-center bg-brand-navyDark/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-3 rounded-lg border border-surface-line bg-white p-5 shadow-elevated">
            <h2 className="text-base font-bold text-brand-navy">Remove / Archive Rate Entry</h2>
            <p className="text-xs font-medium text-slate-600">
              <strong className="text-slate-900">{archiveTarget.carrier.name}</strong> ({archiveTarget.pol.name} → {archiveTarget.pod.name}, {archiveTarget.equipment_type.display_name}, <span className="font-code">v{archiveTarget.version_no}</span>).
              This removes the entry from Enquiry, Comparison, and default Rate History. Per the audit policy, the record is soft-archived rather than permanently erased.
            </p>
            {archiveError && <div className="alert-err">{archiveError}</div>}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Reason for removal *</label>
              <input
                type="text"
                autoFocus
                placeholder="e.g., Entered in error / duplicate / test entry"
                className="input-field"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={() => setArchiveTarget(null)} className="btn-secondary">Cancel</button>
              <button type="button" disabled={archiving} onClick={handleConfirmArchive} className="btn-danger">
                {archiving ? 'Archiving...' : 'Archive & Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {chain && (
        <div
          className="fade-group fixed inset-0 z-50 flex items-center justify-center bg-brand-navyDark/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85svh] w-full max-w-3xl overflow-y-auto rounded-lg border border-surface-line bg-white p-5 shadow-elevated">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-surface-line pb-3">
              <h2 className="text-base font-bold text-brand-navy">
                Revision History Chain ({chain.version_count} versions)
              </h2>
              <button type="button" onClick={() => setChain(null)} className="btn-secondary">Close</button>
            </div>
            <div className="space-y-3">
              {chain.versions.map((v: any) => (
                <div key={v.version_id} className="rounded-md border border-surface-line bg-surface p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-code font-bold text-brand-navy">Version v{v.version_no} · {v.status}</span>
                    <span className="font-code text-slate-600">Entered {v.entry_date} | Valid {v.effective_date} → {v.expiry_date}</span>
                  </div>
                  {v.revision_reason && (
                    <div className="mt-1 break-words text-slate-700"><strong>Reason:</strong> {v.revision_reason}</div>
                  )}
                  {v.load_port_agent_name && (
                    <div className="mt-0.5 break-words text-slate-600"><strong>Load Port Agent:</strong> {v.load_port_agent_name}</div>
                  )}
                  {v.submitted_by && (
                    <div className="mt-0.5 font-medium text-slate-500">Submitted by: {v.submitted_by.full_name}</div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(v.charges || []).filter((c: any) => c.effective_amount !== null).map((c: any) => (
                      <span key={c.charge_code} className="badge-muted font-code">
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
