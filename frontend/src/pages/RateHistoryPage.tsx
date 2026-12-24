import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowUpDown, GitBranch, RotateCcw, Search, Trash2 } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useMastersCache } from '../lib/mastersCache'
import { getExpiryInfo } from '../lib/format'
import { SearchableSelect } from '../components/SearchableSelect'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { Modal } from '../components/ui/Modal'
import { Pagination } from '../components/ui/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { StatusBadge } from '../components/ui/StatusBadge'

type SortKey = 'entry_date' | 'carrier' | 'price' | 'expiry_date'

function getPrimaryCharge(it: any): { label: string; numeric: number; isAllIn: boolean } {
  const charges = it.charges || []
  const basic = charges.find((c: any) => c.charge_code === 'BASIC')
  const lumpsum = charges.find((c: any) => c.charge_code === 'LUMPSUM')
  if (it.pricing_mode === 'ALL_IN_LUMPSUM' && lumpsum && lumpsum.effective_amount !== null) {
    return {
      label: `${lumpsum.currency_code} ${lumpsum.effective_amount}`,
      numeric: Number(lumpsum.effective_amount) || 0,
      isAllIn: true,
    }
  }
  if (basic && basic.effective_amount !== null) {
    return {
      label: `${basic.currency_code} ${basic.effective_amount}`,
      numeric: Number(basic.effective_amount) || 0,
      isAllIn: false,
    }
  }
  if (lumpsum && lumpsum.effective_amount !== null) {
    return {
      label: `${lumpsum.currency_code} ${lumpsum.effective_amount}`,
      numeric: Number(lumpsum.effective_amount) || 0,
      isAllIn: true,
    }
  }
  return { label: 'N/Q', numeric: -1, isAllIn: false }
}

export function RateHistoryPage() {
  const { hasPerm } = useAuth()
  const { getCarriers, getPorts, getReference } = useMastersCache()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const uid = useId()
  const notice = (location.state as { notice?: string } | null)?.notice || ''

  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)

  const [carrierId, setCarrierId] = useState(() => searchParams.get('carrier') || '')
  const [polId, setPolId] = useState(() => searchParams.get('pol') || '')
  const [podId, setPodId] = useState(() => searchParams.get('pod') || '')
  const [equipmentId, setEquipmentId] = useState(() => searchParams.get('equip') || '')
  const [dateFrom, setDateFrom] = useState(() => searchParams.get('from') || '')
  const [dateTo, setDateTo] = useState(() => searchParams.get('to') || '')
  const [showArchived, setShowArchived] = useState(() => searchParams.get('archived') === '1')
  const [showDrafts, setShowDrafts] = useState(() => searchParams.get('drafts') === '1')

  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState(notice)

  const [sortKey, setSortKey] = useState<SortKey>('entry_date')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  const [chain, setChain] = useState<any>(null)
  const [chainLoading, setChainLoading] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<any>(null)
  const [archiveReason, setArchiveReason] = useState('')
  const [archiveError, setArchiveError] = useState('')
  const [archiving, setArchiving] = useState(false)

  useEffect(() => {
    Promise.all([getCarriers(false), getPorts(false), getReference(false)])
      .then(([c, p, r]) => {
        setCarriers(c)
        setPorts(p)
        setRefData(r)
      })
      .catch((e: any) => setErrorMsg(e.message || 'Unable to load filter masters.'))
  }, [getCarriers, getPorts, getReference])

  const fetchHistory = useCallback(
    async (opts?: {
      carrierId?: string
      polId?: string
      podId?: string
      equipmentId?: string
      dateFrom?: string
      dateTo?: string
      showArchived?: boolean
      showDrafts?: boolean
    }) => {
      const s = {
        carrierId: opts?.carrierId ?? carrierId,
        polId: opts?.polId ?? polId,
        podId: opts?.podId ?? podId,
        equipmentId: opts?.equipmentId ?? equipmentId,
        dateFrom: opts?.dateFrom ?? dateFrom,
        dateTo: opts?.dateTo ?? dateTo,
        showArchived: opts?.showArchived ?? showArchived,
        showDrafts: opts?.showDrafts ?? showDrafts,
      }
      setLoading(true)
      setErrorMsg('')
      const urlP = new URLSearchParams()
      if (s.carrierId) urlP.set('carrier', s.carrierId)
      if (s.polId) urlP.set('pol', s.polId)
      if (s.podId) urlP.set('pod', s.podId)
      if (s.equipmentId) urlP.set('equip', s.equipmentId)
      if (s.dateFrom) urlP.set('from', s.dateFrom)
      if (s.dateTo) urlP.set('to', s.dateTo)
      if (s.showArchived) urlP.set('archived', '1')
      if (s.showDrafts) urlP.set('drafts', '1')
      setSearchParams(urlP, { replace: true })

      try {
        const qs = new URLSearchParams()
        if (s.carrierId) qs.set('carrier_id', s.carrierId)
        if (s.polId) qs.set('pol_id', s.polId)
        if (s.podId) qs.set('pod_id', s.podId)
        if (s.equipmentId) qs.set('equipment_type_id', s.equipmentId)
        if (s.dateFrom) qs.set('date_from', s.dateFrom)
        if (s.dateTo) qs.set('date_to', s.dateTo)
        if (s.showArchived) qs.set('include_archived', 'true')
        if (s.showDrafts) qs.set('include_drafts', 'true')
        const data = await apiRequest(`/api/v1/rates/history?${qs.toString()}`)
        setItems(data.items || [])
        setPage(1)
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to load rate history.')
      } finally {
        setLoading(false)
      }
    },
    [carrierId, polId, podId, equipmentId, dateFrom, dateTo, showArchived, showDrafts, setSearchParams]
  )

  useEffect(() => {
    fetchHistory()
    // initial load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleReset = () => {
    setCarrierId('')
    setPolId('')
    setPodId('')
    setEquipmentId('')
    setDateFrom('')
    setDateTo('')
    setShowArchived(false)
    setShowDrafts(false)
    fetchHistory({
      carrierId: '',
      polId: '',
      podId: '',
      equipmentId: '',
      dateFrom: '',
      dateTo: '',
      showArchived: false,
      showDrafts: false,
    })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    fetchHistory()
  }

  const handlePublishDraft = async (it: any) => {
    setErrorMsg('')
    setSuccessMsg('')
    try {
      await apiRequest(`/api/v1/rates/versions/${it.version_id}/publish`, { method: 'POST' })
      setSuccessMsg(`Published draft ${it.carrier.name} (${it.pol.name} → ${it.pod.name}, v${it.version_no}).`)
      await fetchHistory()
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to publish draft.')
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
      setSuccessMsg(
        `Archived ${archiveTarget.carrier.name} (${archiveTarget.pol.name} → ${archiveTarget.pod.name}, v${archiveTarget.version_no}). Audit trail preserved.`
      )
      setArchiveTarget(null)
      setArchiveReason('')
      await fetchHistory()
    } catch (err: any) {
      setArchiveError(err.message || 'Failed to archive entry.')
    } finally {
      setArchiving(false)
    }
  }

  const openChain = async (seriesId: string) => {
    setErrorMsg('')
    setChainLoading(true)
    try {
      const data = await apiRequest(`/api/v1/rates/${seriesId}`)
      setChain(data)
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to load revision history chain.')
    } finally {
      setChainLoading(false)
    }
  }

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir(key === 'carrier' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  const sortedItems = useMemo(() => {
    const arr = [...items]
    arr.sort((a, b) => {
      let cmp = 0
      if (sortKey === 'entry_date') cmp = (a.entry_date || '').localeCompare(b.entry_date || '')
      else if (sortKey === 'carrier') cmp = (a.carrier?.name || '').localeCompare(b.carrier?.name || '')
      else if (sortKey === 'expiry_date') cmp = (a.expiry_date || '').localeCompare(b.expiry_date || '')
      else if (sortKey === 'price') cmp = getPrimaryCharge(a).numeric - getPrimaryCharge(b).numeric
      return sortDir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [items, sortKey, sortDir])

  const pageItems = sortedItems.slice((page - 1) * pageSize, page * pageSize)

  const portOptions = useMemo(
    () => ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country })),
    [ports]
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rate History & Revisions"
        description="Permanent append-only record across entry dates, validity windows, and carrier revisions."
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => fetchHistory()} />}
      {successMsg && (
        <Alert tone="ok" onDismiss={() => setSuccessMsg('')}>
          {successMsg}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor={`${uid}-carrier`} className="mb-1 block text-xs font-medium text-slate-700">Carrier</label>
            <SearchableSelect
              id={`${uid}-carrier`}
              allowClear
              options={carriers.map((c) => ({ value: c.id, label: c.name }))}
              value={carrierId}
              onChange={setCarrierId}
              placeholder="All carriers"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-pol`} className="mb-1 block text-xs font-medium text-slate-700">POL</label>
            <SearchableSelect
              id={`${uid}-pol`}
              allowClear
              options={portOptions}
              value={polId}
              onChange={setPolId}
              placeholder="All POL"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-pod`} className="mb-1 block text-xs font-medium text-slate-700">POD</label>
            <SearchableSelect
              id={`${uid}-pod`}
              allowClear
              options={portOptions}
              value={podId}
              onChange={setPodId}
              placeholder="All POD"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-equip`} className="mb-1 block text-xs font-medium text-slate-700">Equipment</label>
            <select id={`${uid}-equip`} className="input-field" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">All equipment</option>
              {refData?.equipment_types.map((e: any) => <option key={e.id} value={e.id}>{e.display_name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-from`} className="mb-1 block text-xs font-medium text-slate-700">Entry From</label>
            <input id={`${uid}-from`} type="date" className="input-field font-code" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`${uid}-to`} className="mb-1 block text-xs font-medium text-slate-700">Entry To</label>
            <input id={`${uid}-to`} type="date" className="input-field font-code" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            {(hasPerm('rate:create') || hasPerm('rate:revise')) && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={showDrafts}
                  onChange={(e) => {
                    setShowDrafts(e.target.checked)
                    fetchHistory({ showDrafts: e.target.checked })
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
                    fetchHistory({ showArchived: e.target.checked })
                  }}
                />
                Show archived entries
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleReset} className="btn-secondary">
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              Reset
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              {loading ? 'Loading...' : 'Filter History'}
            </button>
          </div>
        </div>
      </form>

      {loading && items.length === 0 ? (
        <LoadingState label="Loading rate history..." rows={6} />
      ) : (
        <div className="card overflow-hidden">
          {items.length === 0 ? (
            <EmptyState
              title="No rate history records match"
              description="Try expanding the entry date range or resetting active filters."
              action={<button type="button" onClick={handleReset} className="btn-secondary">Reset Filters</button>}
            />
          ) : (
            <>
              <div className="table-scroll">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line bg-surface text-slate-700">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        <button type="button" onClick={() => toggleSort('entry_date')} className="inline-flex items-center gap-1 hover:text-brand-navy">
                          Entry Date <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        <button type="button" onClick={() => toggleSort('carrier')} className="inline-flex items-center gap-1 hover:text-brand-navy">
                          Carrier <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Route</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Equip</th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Category / Comm</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                        <button type="button" onClick={() => toggleSort('price')} className="inline-flex items-center gap-1 hover:text-brand-navy">
                          Basic / All-In <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        <button type="button" onClick={() => toggleSort('expiry_date')} className="inline-flex items-center gap-1 hover:text-brand-navy">
                          Validity <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">Status / Rev</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-muted">
                    {pageItems.map((it) => {
                      const exp = getExpiryInfo(it.expiry_date)
                      const expCls = exp.tone === 'err' ? 'badge-err' : exp.tone === 'warn' ? 'badge-warn' : 'badge-ok'
                      const price = getPrimaryCharge(it)
                      return (
                        <tr key={it.version_id} className="transition-colors hover:bg-surface">
                          <td className="font-code whitespace-nowrap px-3 py-2 text-slate-600">{it.entry_date}</td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-brand-navy">{it.carrier.name}</div>
                            {it.load_port_agent_name && (
                              <div className="break-words text-xs font-medium text-slate-600">
                                Agent: {it.load_port_agent_name}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-700">{it.pol.name} → {it.pod.name}</td>
                          <td className="px-3 py-2 font-medium text-slate-700">{it.equipment_type.display_name}</td>
                          <td className="px-3 py-2">
                            <div className="text-slate-700">{it.rate_category.name}</div>
                            {it.commodity.is_restricted && <span className="badge-warn mt-1">{it.commodity.name}</span>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                            <div>{price.label}</div>
                            {price.isAllIn && (
                              <div className="text-xs font-medium text-slate-600">All-In Lumpsum</div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-code whitespace-nowrap text-slate-700">
                              {it.effective_date} → {it.expiry_date}
                            </div>
                            {it.status === 'PUBLISHED' && exp.tone !== 'ok' && (
                              <span className={`${expCls} mt-1`}>{exp.label}</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={it.status} suffix={`v${it.version_no}`} />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex flex-nowrap justify-end gap-3">
                              <button
                                type="button"
                                disabled={chainLoading}
                                onClick={() => openChain(it.series_id)}
                                className="link-action inline-flex items-center gap-1"
                              >
                                <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Chain
                              </button>
                              {hasPerm('rate:revise') && it.status === 'DRAFT' && (
                                <button type="button" onClick={() => handlePublishDraft(it)} className="link-success">
                                  Publish
                                </button>
                              )}
                              {hasPerm('rate:revise') && it.status === 'PUBLISHED' && (
                                <Link to={`/rates/new?revise=${it.series_id}`} className="link-accent">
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
                                  className="link-danger inline-flex items-center gap-1"
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={page}
                pageSize={pageSize}
                total={sortedItems.length}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </>
          )}
        </div>
      )}

      <Modal
        open={!!archiveTarget}
        title="Remove / Archive Rate Entry"
        description={
          archiveTarget
            ? `${archiveTarget.carrier.name} (${archiveTarget.pol.name} → ${archiveTarget.pod.name}, ${archiveTarget.equipment_type.display_name}, v${archiveTarget.version_no})`
            : undefined
        }
        onClose={archiving ? () => {} : () => setArchiveTarget(null)}
        maxWidthClass="max-w-md"
        dismissOnBackdrop={!archiving}
        footer={
          <>
            <button type="button" disabled={archiving} onClick={() => setArchiveTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="button" disabled={archiving} onClick={handleConfirmArchive} className="btn-danger">
              {archiving ? 'Archiving...' : 'Archive & Remove'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs font-medium text-slate-600">
            This removes the entry from Enquiry, Comparison, and default Rate History. Per the audit policy, the record is soft-archived rather than permanently erased.
          </p>
          {archiveError && <Alert tone="err">{archiveError}</Alert>}
          <div>
            <label htmlFor={`${uid}-arch-reason`} className="mb-1 block text-xs font-semibold text-slate-700">
              Reason for removal *
            </label>
            <input
              id={`${uid}-arch-reason`}
              type="text"
              placeholder="e.g., Entered in error / duplicate / test entry"
              className="input-field"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={!!chain}
        title={chain ? `Revision History Chain (${chain.version_count} versions)` : 'Revision History Chain'}
        onClose={() => setChain(null)}
        maxWidthClass="max-w-3xl"
        footer={
          <button type="button" onClick={() => setChain(null)} className="btn-secondary">
            Close
          </button>
        }
      >
        <div className="space-y-3">
          {chain?.versions.map((v: any) => (
            <div key={v.version_id} className="rounded-md border border-surface-line bg-surface p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge status={v.status} suffix={`v${v.version_no}`} />
                <span className="font-code text-slate-600">
                  Entered {v.entry_date} · Valid {v.effective_date} → {v.expiry_date}
                </span>
              </div>
              {v.revision_reason && (
                <div className="mt-1.5 break-words text-slate-700"><strong>Reason:</strong> {v.revision_reason}</div>
              )}
              {v.load_port_agent_name && (
                <div className="mt-0.5 break-words text-slate-600"><strong>Load Port Agent:</strong> {v.load_port_agent_name}</div>
              )}
              {v.submitted_by && (
                <div className="mt-0.5 font-medium text-slate-600">Submitted by: {v.submitted_by.full_name}</div>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(v.charges || []).filter((c: any) => c.effective_amount !== null).map((c: any) => (
                  <span key={c.charge_code} className="badge-muted font-code">
                    {c.charge_code}: {c.currency_code} {c.effective_amount}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  )
}
