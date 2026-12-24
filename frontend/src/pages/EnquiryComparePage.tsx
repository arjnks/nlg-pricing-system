import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileSpreadsheet, FileText, RotateCcw, Search } from 'lucide-react'
import { apiRequest, downloadFile } from '../lib/api'
import { useMastersCache } from '../lib/mastersCache'
import { getEffectiveInfo, getTodayIsoLocal } from '../lib/format'
import { SearchableSelect } from '../components/SearchableSelect'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'

const CHARGE_ORDER = [
  { code: 'BASIC', label: 'Basic Freight' },
  { code: 'BAF', label: 'BAF' },
  { code: 'CAF', label: 'CAF' },
  { code: 'WRS', label: 'WRS' },
  { code: 'PSS', label: 'PSS' },
  { code: 'GRI', label: 'GRI' },
  { code: 'LSS', label: 'LSS' },
  { code: 'EBS', label: 'EBS' },
  { code: 'LUMPSUM', label: 'Lumpsum' },
]

export function EnquiryComparePage() {
  const { getPorts, getReference } = useMastersCache()
  const [searchParams, setSearchParams] = useSearchParams()
  const uid = useId()

  const [ports, setPorts] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)
  const [metaError, setMetaError] = useState('')

  const [polId, setPolId] = useState(() => searchParams.get('pol') || '')
  const [podId, setPodId] = useState(() => searchParams.get('pod') || '')
  const [equipmentId, setEquipmentId] = useState(() => searchParams.get('equip') || '')
  const [commodityId, setCommodityId] = useState(() => searchParams.get('comm') || '')
  const [categoryId, setCategoryId] = useState(() => searchParams.get('cat') || '')
  const [targetCurrency, setTargetCurrency] = useState(() => searchParams.get('ccy') || '')
  const [enquiryDate, setEnquiryDate] = useState(() => searchParams.get('date') || getTodayIsoLocal())
  const [asOfMode, setAsOfMode] = useState(() => {
    const m = searchParams.get('mode')
    return m === 'TRANSACTION_TIME' ? 'TRANSACTION_TIME' : 'VALIDITY_WINDOW'
  })

  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [exportError, setExportError] = useState('')
  const [result, setResult] = useState<any>(null)
  const [exportingKind, setExportingKind] = useState<'xlsx' | 'pdf' | null>(null)

  const loadMeta = useCallback(async () => {
    setMetaError('')
    try {
      const [p, r] = await Promise.all([getPorts(false), getReference(false)])
      setPorts(p)
      setRefData(r)
    } catch (e: any) {
      setMetaError(e.message || 'Unable to load port and reference masters.')
    }
  }, [getPorts, getReference])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  const executeSearch = useCallback(
    async (overrides?: {
      polId: string
      podId: string
      equipmentId: string
      commodityId: string
      categoryId: string
      targetCurrency: string
      enquiryDate: string
      asOfMode: string
    }) => {
      const s = overrides || {
        polId,
        podId,
        equipmentId,
        commodityId,
        categoryId,
        targetCurrency,
        enquiryDate,
        asOfMode,
      }
      if (!s.polId || !s.podId) {
        setSearchError('Select both Port of Loading (POL) and Port of Destination (POD).')
        return
      }
      setSearchError('')
      setExportError('')
      setLoading(true)

      const urlParams = new URLSearchParams()
      urlParams.set('pol', s.polId)
      urlParams.set('pod', s.podId)
      if (s.enquiryDate) urlParams.set('date', s.enquiryDate)
      if (s.equipmentId) urlParams.set('equip', s.equipmentId)
      if (s.commodityId) urlParams.set('comm', s.commodityId)
      if (s.categoryId) urlParams.set('cat', s.categoryId)
      if (s.targetCurrency) urlParams.set('ccy', s.targetCurrency)
      if (s.asOfMode !== 'VALIDITY_WINDOW') urlParams.set('mode', s.asOfMode)
      setSearchParams(urlParams, { replace: true })

      try {
        const params = new URLSearchParams({
          pol_id: s.polId,
          pod_id: s.podId,
          enquiry_date: s.enquiryDate,
          as_of_mode: s.asOfMode,
        })
        if (s.equipmentId) params.set('equipment_type_id', s.equipmentId)
        if (s.commodityId) params.set('commodity_id', s.commodityId)
        if (s.categoryId) params.set('rate_category_id', s.categoryId)
        if (s.targetCurrency) params.set('target_currency', s.targetCurrency)
        const data = await apiRequest(`/api/v1/enquiry/search?${params.toString()}`)
        setResult(data)
      } catch (e: any) {
        setSearchError(e.message || 'Unable to retrieve freight rates.')
      } finally {
        setLoading(false)
      }
    },
    [polId, podId, equipmentId, commodityId, categoryId, targetCurrency, enquiryDate, asOfMode, setSearchParams]
  )

  useEffect(() => {
    const p = searchParams.get('pol')
    const d = searchParams.get('pod')
    if (p && d && !result) {
      executeSearch({
        polId: p,
        podId: d,
        equipmentId: searchParams.get('equip') || '',
        commodityId: searchParams.get('comm') || '',
        categoryId: searchParams.get('cat') || '',
        targetCurrency: searchParams.get('ccy') || '',
        enquiryDate: searchParams.get('date') || getTodayIsoLocal(),
        asOfMode: searchParams.get('mode') === 'TRANSACTION_TIME' ? 'TRANSACTION_TIME' : 'VALIDITY_WINDOW',
      })
    }
    // run once on mount to restore shared links
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleReset = () => {
    setPolId('')
    setPodId('')
    setEquipmentId('')
    setCommodityId('')
    setCategoryId('')
    setTargetCurrency('')
    setEnquiryDate(getTodayIsoLocal())
    setAsOfMode('VALIDITY_WINDOW')
    setResult(null)
    setSearchError('')
    setExportError('')
    setSearchParams({}, { replace: true })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    executeSearch()
  }

  const handleExport = async (kind: 'xlsx' | 'pdf') => {
    if (!polId || !podId) return
    setExportError('')
    setExportingKind(kind)
    try {
      await downloadFile(
        `/api/v1/exports/comparison/${kind}`,
        `NLG_Comparison_${enquiryDate}.${kind}`,
        {
          method: 'POST',
          body: JSON.stringify({
            pol_id: polId,
            pod_id: podId,
            equipment_type_id: equipmentId || null,
            commodity_id: commodityId || null,
            rate_category_id: categoryId || null,
            comparison_date: enquiryDate,
            target_currency: targetCurrency || null,
            as_of_mode: asOfMode,
          }),
        }
      )
    } catch (e: any) {
      setExportError(e.message || `Failed to export ${kind.toUpperCase()} report.`)
    } finally {
      setExportingKind(null)
    }
  }

  const portOptions = useMemo(
    () =>
      ports.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: p.unlocode ? `${p.country} · ${p.unlocode}` : p.country,
      })),
    [ports]
  )

  const items: any[] = result?.items || []
  const anyStaleFx = items.some((i) => i.has_stale_fx)

  // Highlight lowest ONLY among strictly comparable rates (same equip, commodity, currency, total status)
  const lowestComparableIds = useMemo(() => {
    const groups = new Map<string, Array<{ id: string; val: number }>>()
    for (const it of items) {
      const useConverted = !!targetCurrency && it.primary_currency_code !== targetCurrency
      const rawVal = useConverted ? it.converted_total_sum : it.original_total_sum
      if (rawVal === null || rawVal === undefined) continue
      const num = Number(rawVal)
      if (!Number.isFinite(num) || num <= 0) continue
      const ccy = useConverted ? targetCurrency : it.primary_currency_code
      const key = `${it.equipment_type.id}|${it.commodity.id}|${ccy}|${it.total_status}`
      const arr = groups.get(key) || []
      arr.push({ id: it.version_id, val: num })
      groups.set(key, arr)
    }
    const winners = new Set<string>()
    for (const arr of groups.values()) {
      if (arr.length < 2) continue
      const minVal = Math.min(...arr.map((a) => a.val))
      for (const a of arr) {
        if (Math.abs(a.val - minVal) < 0.0001) winners.add(a.id)
      }
    }
    return winners
  }, [items, targetCurrency])

  const chargeCell = (it: any, code: string) => {
    const ch = (it.charges || []).find((c: any) => c.charge_code === code)
    if (!ch || ch.effective_amount === null) {
      return <span className="font-medium text-slate-600">N/Q</span>
    }
    const orig = `${ch.currency_code} ${ch.effective_amount}`
    if (targetCurrency && ch.currency_code !== targetCurrency) {
      return (
        <div>
          <div className="tabular-nums text-slate-900">{orig}</div>
          <div className="font-code text-xs font-medium text-status-infoText">
            {ch.converted_amount ? `${targetCurrency} ${ch.converted_amount}` : 'FX missing'}
          </div>
        </div>
      )
    }
    return <span className="tabular-nums text-slate-900">{orig}</span>
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Port-to-Port Enquiry & Comparison"
        description="Compare matching shipping-line rates side by side for current or historical dates."
        actions={
          items.length > 0 && (
            <>
              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => handleExport('xlsx')}
                className="btn-secondary"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-status-okSolid" aria-hidden="true" />
                {exportingKind === 'xlsx' ? 'Exporting...' : 'Export Excel'}
              </button>
              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => handleExport('pdf')}
                className="btn-secondary"
              >
                <FileText className="h-4 w-4 shrink-0 text-status-errSolid" aria-hidden="true" />
                {exportingKind === 'pdf' ? 'Exporting...' : 'Export PDF'}
              </button>
            </>
          )
        }
      />

      {metaError && <ErrorState message={metaError} onRetry={loadMeta} />}

      <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
        {/* Primary required search row */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_0.9fr_auto]">
          <div>
            <label htmlFor={`${uid}-pol`} className="mb-1 block text-xs font-semibold text-brand-navy">
              Port of Loading (POL) *
            </label>
            <SearchableSelect
              id={`${uid}-pol`}
              required
              options={portOptions}
              value={polId}
              onChange={setPolId}
              placeholder="Select POL..."
              allowClear
            />
          </div>
          <div>
            <label htmlFor={`${uid}-pod`} className="mb-1 block text-xs font-semibold text-brand-navy">
              Port of Destination (POD) *
            </label>
            <SearchableSelect
              id={`${uid}-pod`}
              required
              options={portOptions}
              value={podId}
              onChange={setPodId}
              placeholder="Select POD..."
              allowClear
            />
          </div>
          <div>
            <label htmlFor={`${uid}-date`} className="mb-1 block text-xs font-semibold text-brand-navy">
              Enquiry Date
            </label>
            <input
              id={`${uid}-date`}
              type="date"
              className="input-field font-code"
              value={enquiryDate}
              onChange={(e) => setEnquiryDate(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" disabled={loading} className="btn-primary flex-1 lg:flex-none">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              {loading ? 'Searching...' : 'Retrieve & Compare'}
            </button>
            <button type="button" onClick={handleReset} className="btn-secondary" title="Clear all filters">
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        {/* Optional refinement filters */}
        <div className="grid grid-cols-1 gap-3 border-t border-surface-line pt-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor={`${uid}-equip`} className="mb-1 block text-xs font-medium text-slate-700">
              Equipment Type
            </label>
            <select id={`${uid}-equip`} className="input-field" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">All equipment types</option>
              {refData?.equipment_types.map((e: any) => (
                <option key={e.id} value={e.id}>{e.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-comm`} className="mb-1 block text-xs font-medium text-slate-700">
              Commodity
            </label>
            <select id={`${uid}-comm`} className="input-field" value={commodityId} onChange={(e) => setCommodityId(e.target.value)}>
              <option value="">All commodities (labeled)</option>
              {refData?.commodities.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}{c.is_restricted ? ' (Restricted)' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-cat`} className="mb-1 block text-xs font-medium text-slate-700">
              Rate Category
            </label>
            <select id={`${uid}-cat`} className="input-field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {refData?.rate_categories.map((rc: any) => (
                <option key={rc.id} value={rc.id}>{rc.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-ccy`} className="mb-1 block text-xs font-medium text-slate-700">
              Comparison Currency
            </label>
            <select id={`${uid}-ccy`} className="input-field" value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)}>
              <option value="">Keep original currency</option>
              {refData?.currencies.map((cc: any) => (
                <option key={cc.code} value={cc.code}>Convert to {cc.code}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-mode`} className="mb-1 block text-xs font-medium text-slate-700">
              Historical Mode
            </label>
            <select id={`${uid}-mode`} className="input-field" value={asOfMode} onChange={(e) => setAsOfMode(e.target.value)}>
              <option value="VALIDITY_WINDOW">Rate Validity (latest rev)</option>
              <option value="TRANSACTION_TIME">Recorded At (as known)</option>
            </select>
          </div>
        </div>

        <p className="text-xs font-medium text-slate-600">
          Legend: <strong className="font-code">N/Q</strong> = Not quoted (distinct from <span className="font-code">0.00</span>). Original rate currencies are preserved; conversion uses the applicable date snapshot.
        </p>
      </form>

      {searchError && <Alert tone="err" onDismiss={() => setSearchError('')}>{searchError}</Alert>}
      {exportError && <Alert tone="err" onDismiss={() => setExportError('')}>{exportError}</Alert>}

      {anyStaleFx && (
        <Alert tone="warn">
          One or more converted totals rely on stale exchange-rate snapshots. Check exact FX date shown per carrier.
        </Alert>
      )}

      {loading && <LoadingState label="Retrieving matching freight rates..." rows={6} />}

      {!loading && result && items.length === 0 && (
        <div className="card">
          <EmptyState
            title={`No matching rates for ${result.pol.name} to ${result.pod.name} on ${result.enquiry_date}`}
            description="Try a different enquiry date, clear optional filters, or inspect historical rate entries."
            action={<button type="button" onClick={handleReset} className="btn-secondary">Reset Filters</button>}
          />
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-2.5 text-xs font-medium text-slate-600">
            <span>
              <strong className="text-brand-navy">{result.pol.name}</strong> →{' '}
              <strong className="text-brand-navy">{result.pod.name}</strong> ·{' '}
              <span className="font-code">{result.enquiry_date}</span> ·{' '}
              <strong>{items.length}</strong> carrier quote{items.length === 1 ? '' : 's'}
            </span>
            {lowestComparableIds.size > 0 && (
              <span className="text-xs font-medium text-status-okText">
                Lowest badge compares only identical equipment, commodity, currency, and total basis.
              </span>
            )}
          </div>
          <div className="table-scroll">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-brand-navy text-white">
                  <th scope="col" className="sticky left-0 z-10 min-w-[160px] bg-brand-navy px-3 py-3 font-semibold">
                    Charge / Attribute
                  </th>
                  {items.map((it) => {
                    const effInfo = getEffectiveInfo(it.effective_date, it.expiry_date, result?.enquiry_date || enquiryDate)
                    const badgeCls =
                      it.validity_flag === 'EXPIRED'
                        ? 'bg-status-errSolid text-white'
                        : it.validity_flag === 'UPCOMING'
                        ? 'bg-status-infoBg text-brand-navy'
                        : effInfo.tone === 'warn'
                        ? 'bg-brand-amber text-brand-navyDark'
                        : 'bg-status-okSolid text-white'
                    const isLowest = lowestComparableIds.has(it.version_id)
                    return (
                      <th scope="col" key={it.version_id} className="min-w-[180px] px-3 py-3 align-top">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-bold">{it.carrier.name}</span>
                          {isLowest && (
                            <span className="shrink-0 whitespace-nowrap rounded bg-brand-amber px-1.5 py-0.5 text-xs font-semibold text-brand-navyDark">
                              Lowest
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-slate-200">
                          {it.equipment_type.display_name} · {it.rate_category.name}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {it.commodity.is_restricted && (
                            <span className="inline-flex items-center whitespace-nowrap rounded bg-brand-amber px-1.5 py-0.5 text-xs font-semibold text-brand-navyDark">
                              {it.commodity.name}
                            </span>
                          )}
                          <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold ${badgeCls}`}>
                            {effInfo.label}
                          </span>
                        </div>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {CHARGE_ORDER.map((ch) => (
                  <tr key={ch.code} className="transition-colors hover:bg-surface">
                    <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                      {ch.label}
                    </th>
                    {items.map((it) => (
                      <td key={it.version_id} className="px-3 py-2 text-right font-medium">
                        {chargeCell(it, ch.code)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-surface-muted font-semibold">
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-surface-muted px-3 py-2.5 text-brand-navy">
                    Total (Sum)
                  </th>
                  {items.map((it) => (
                    <td
                      key={it.version_id}
                      className={`px-3 py-2.5 text-right ${lowestComparableIds.has(it.version_id) ? 'bg-status-okBg/60' : ''}`}
                    >
                      <div className="tabular-nums text-brand-navy">
                        {it.original_total_sum !== null ? `${it.primary_currency_code} ${it.original_total_sum}` : 'N/A'}
                      </div>
                      {targetCurrency && it.primary_currency_code !== targetCurrency && (
                        <div className="font-code text-xs font-medium text-status-infoText">
                          {it.converted_total_sum !== null ? `${targetCurrency} ${it.converted_total_sum}` : 'FX missing'}
                        </div>
                      )}
                      <div className="mt-0.5 text-xs font-medium text-slate-600">{it.total_status}</div>
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Validity Period
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="font-code whitespace-nowrap px-3 py-2 text-slate-700">
                      {it.effective_date} → {it.expiry_date}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Free Time
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="px-3 py-2 text-slate-700">
                      {[
                        it.free_time_combined_days != null ? `${it.free_time_combined_days}d comb` : null,
                        it.free_time_demurrage_days != null ? `${it.free_time_demurrage_days}d DEM` : null,
                        it.free_time_detention_days != null ? `${it.free_time_detention_days}d DET` : null,
                      ]
                        .filter(Boolean)
                        .join(' / ') || '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Container Weight
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="px-3 py-2 tabular-nums text-slate-700">
                      {it.container_weight_value ? `${it.container_weight_value} ${it.container_weight_unit || ''}` : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Load Port Agent
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="break-words px-3 py-2 text-slate-700">
                      {it.load_port_agent_name || '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Remarks
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="max-w-[240px] break-words px-3 py-2 text-slate-600">
                      {it.remarks || '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 border-r border-surface-line bg-white px-3 py-2 font-medium text-slate-700">
                    Entry / Rev
                  </th>
                  {items.map((it) => (
                    <td key={it.version_id} className="font-code px-3 py-2 text-slate-600">
                      {it.entry_date} (v{it.version_no})
                      {it.submitted_by && (
                        <div className="font-sans text-xs font-medium text-slate-600">{it.submitted_by.full_name}</div>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
