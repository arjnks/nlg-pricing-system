import { useEffect, useState } from 'react'
import { AlertTriangle, FileSpreadsheet, FileText, Search } from 'lucide-react'
import { apiRequest, downloadFile } from '../lib/api'
import { SearchableSelect } from '../components/SearchableSelect'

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
  const [ports, setPorts] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)

  const [polId, setPolId] = useState('')
  const [podId, setPodId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [commodityId, setCommodityId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [targetCurrency, setTargetCurrency] = useState('')
  const [enquiryDate, setEnquiryDate] = useState(() => {
    const d = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  })
  const [asOfMode, setAsOfMode] = useState('VALIDITY_WINDOW')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<any>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    Promise.all([
      apiRequest('/api/v1/masters/ports'),
      apiRequest('/api/v1/masters/reference'),
    ]).then(([p, r]) => {
      setPorts(p)
      setRefData(r)
    })
  }, [])

  const portOptions = ports.map((p) => ({
    value: p.id,
    label: p.name,
    sublabel: `${p.country}${p.unlocode ? ` · ${p.unlocode}` : ''}`,
  }))

  const handleSearch = async () => {
    if (!polId || !podId) {
      setError('Select both Port of Loading (POL) and Port of Destination (POD).')
      return
    }
    setError('')
    setLoading(true)
    try {
      const params = new URLSearchParams({
        pol_id: polId,
        pod_id: podId,
        enquiry_date: enquiryDate,
        as_of_mode: asOfMode,
      })
      if (equipmentId) params.set('equipment_type_id', equipmentId)
      if (commodityId) params.set('commodity_id', commodityId)
      if (categoryId) params.set('rate_category_id', categoryId)
      if (targetCurrency) params.set('target_currency', targetCurrency)
      const data = await apiRequest(`/api/v1/enquiry/search?${params.toString()}`)
      setResult(data)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const handleExport = async (kind: 'xlsx' | 'pdf') => {
    if (!polId || !podId) return
    setExporting(true)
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
      setError(e.message)
    } finally {
      setExporting(false)
    }
  }

  const items: any[] = result?.items || []
  const anyStaleFx = items.some((i) => i.has_stale_fx)

  const chargeCell = (it: any, code: string) => {
    const ch = (it.charges || []).find((c: any) => c.charge_code === code)
    if (!ch || ch.effective_amount === null) {
      return <span className="text-slate-400">N/Q</span>
    }
    const orig = `${ch.currency_code} ${ch.effective_amount}`
    if (targetCurrency && ch.currency_code !== targetCurrency) {
      return (
        <div>
          <div className="tabular-nums text-slate-900">{orig}</div>
          <div className="tabular-nums text-[11px] font-medium text-blue-700">
            {ch.converted_amount ? `${targetCurrency} ${ch.converted_amount}` : 'FX missing'}
          </div>
        </div>
      )
    }
    return <span className="tabular-nums text-slate-900">{orig}</span>
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Port-to-Port Enquiry & Carrier Comparison</h1>
          <p className="text-xs text-slate-500">
            Retrieve matching shipping lines side by side for current or historical dates. Expired rates are excluded from current searches.
          </p>
        </div>
        {items.length > 0 && (
          <div className="flex gap-2">
            <button type="button" disabled={exporting} onClick={() => handleExport('xlsx')} className="btn-secondary">
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Export Excel
            </button>
            <button type="button" disabled={exporting} onClick={() => handleExport('pdf')} className="btn-secondary">
              <FileText className="h-4 w-4 text-red-700" />
              Export PDF
            </button>
          </div>
        )}
      </div>

      <div className="card p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Port of Loading (POL) *</label>
            <SearchableSelect options={portOptions} value={polId} onChange={setPolId} placeholder="Select POL..." />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Port of Destination (POD) *</label>
            <SearchableSelect options={portOptions} value={podId} onChange={setPodId} placeholder="Select POD..." />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Equipment Type</label>
            <select className="input-field" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">All equipment types</option>
              {refData?.equipment_types.map((e: any) => (
                <option key={e.id} value={e.id}>{e.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Enquiry / Historical Date</label>
            <input type="date" className="input-field" value={enquiryDate} onChange={(e) => setEnquiryDate(e.target.value)} />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Commodity</label>
            <select className="input-field" value={commodityId} onChange={(e) => setCommodityId(e.target.value)}>
              <option value="">All commodities (labeled)</option>
              {refData?.commodities.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}{c.is_restricted ? ' (Restricted)' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Rate Category</label>
            <select className="input-field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {refData?.rate_categories.map((rc: any) => (
                <option key={rc.id} value={rc.id}>{rc.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Comparison Currency (Optional)</label>
            <select className="input-field" value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)}>
              <option value="">Keep original currency</option>
              {refData?.currencies.map((cc: any) => (
                <option key={cc.code} value={cc.code}>Convert to {cc.code}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Historical Lookup Mode</label>
            <select className="input-field" value={asOfMode} onChange={(e) => setAsOfMode(e.target.value)}>
              <option value="VALIDITY_WINDOW">Validity Window (latest rev)</option>
              <option value="TRANSACTION_TIME">Transaction Time (as known on date)</option>
            </select>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <p className="text-[11px] text-slate-500">
            Legend: <strong>N/Q</strong> = Not quoted (distinct from 0.00). Original amounts are never overwritten by conversion.
          </p>
          <button type="button" onClick={handleSearch} disabled={loading} className="btn-primary">
            <Search className="h-4 w-4" />
            {loading ? 'Searching...' : 'Retrieve & Compare'}
          </button>
        </div>
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}

      {anyStaleFx && (
        <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          One or more converted totals rely on stale exchange-rate snapshots. Check exact FX date shown per carrier.
        </div>
      )}

      {result && items.length === 0 && (
        <div className="card p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No matching rates found for {result.pol.name} to {result.pod.name} on {result.enquiry_date}.
          </p>
          <p className="mt-1 text-xs text-slate-500">Try a different date, remove optional filters, or inspect Rate History.</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-brand-navy text-white">
                <th className="sticky left-0 z-10 min-w-[155px] bg-brand-navy px-3 py-3 font-semibold">Charge / Attribute</th>
                {items.map((it) => (
                  <th key={it.version_id} className="min-w-[165px] border-l border-white/10 px-3 py-3 align-top">
                    <div className="font-bold">{it.carrier.name}</div>
                    <div className="mt-0.5 text-[10px] font-normal text-slate-200">
                      {it.equipment_type.display_name} · {it.rate_category.name}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {it.commodity.is_restricted && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-900">
                          {it.commodity.name}
                        </span>
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                          it.validity_flag === 'EXPIRED'
                            ? 'bg-red-500 text-white'
                            : it.validity_flag === 'UPCOMING'
                            ? 'bg-blue-400 text-slate-900'
                            : 'bg-emerald-500 text-white'
                        }`}
                      >
                        {it.validity_flag}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {CHARGE_ORDER.map((ch) => (
                <tr key={ch.code} className="hover:bg-slate-50">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">{ch.label}</td>
                  {items.map((it) => (
                    <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 text-right">
                      {chargeCell(it, ch.code)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-slate-100 font-semibold">
                <td className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 text-brand-navy">Total (Sum)</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-200 px-3 py-2.5 text-right">
                    <div className="tabular-nums text-brand-navy">
                      {it.original_total_sum !== null ? `${it.primary_currency_code} ${it.original_total_sum}` : 'N/A'}
                    </div>
                    {targetCurrency && it.primary_currency_code !== targetCurrency && (
                      <div className="tabular-nums text-[11px] text-blue-700">
                        {it.converted_total_sum !== null ? `${targetCurrency} ${it.converted_total_sum}` : 'FX missing'}
                      </div>
                    )}
                    <div className="mt-0.5 text-[9px] font-medium text-slate-500">{it.total_status}</div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Validity Period</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 tabular-nums text-slate-700">
                    {it.effective_date} to {it.expiry_date}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Free Time</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 text-slate-700">
                    {[
                      it.free_time_combined_days != null ? `${it.free_time_combined_days}d comb` : null,
                      it.free_time_demurrage_days != null ? `${it.free_time_demurrage_days}d DEM` : null,
                      it.free_time_detention_days != null ? `${it.free_time_detention_days}d DET` : null,
                    ]
                      .filter(Boolean)
                      .join(' / ') || '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Container Weight</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 tabular-nums text-slate-700">
                    {it.container_weight_value ? `${it.container_weight_value} ${it.container_weight_unit || ''}` : '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Load Port Agent</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 text-slate-700">
                    {it.load_port_agent_name || '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Remarks</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 text-slate-600">
                    {it.remarks || '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-slate-700">Entry / Rev</td>
                {items.map((it) => (
                  <td key={it.version_id} className="border-l border-slate-100 px-3 py-2 tabular-nums text-slate-500">
                    {it.entry_date} (v{it.version_no})
                    {it.submitted_by && <div className="text-[10px]">{it.submitted_by.full_name}</div>}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
