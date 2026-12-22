import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { SearchableSelect } from '../components/SearchableSelect'

const CHARGE_CODES = [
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

export function RateEntryPage() {
  const [params] = useSearchParams()
  const reviseSeriesId = params.get('revise')
  const navigate = useNavigate()

  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [agents, setAgents] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)

  const [carrierId, setCarrierId] = useState('')
  const [polId, setPolId] = useState('')
  const [podId, setPodId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [commodityId, setCommodityId] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [pricingMode, setPricingMode] = useState('ITEMIZED')
  const [effectiveDate, setEffectiveDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [ftCombined, setFtCombined] = useState('')
  const [ftDem, setFtDem] = useState('')
  const [ftDet, setFtDet] = useState('')
  const [weightVal, setWeightVal] = useState('')
  const [weightUnit, setWeightUnit] = useState('MT')
  const [loadPortAgentId, setLoadPortAgentId] = useState('')
  const [loadPortAgentName, setLoadPortAgentName] = useState('')
  const [remarks, setRemarks] = useState('')
  const [revisionReason, setRevisionReason] = useState('')
  const [charges, setCharges] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const resetFormBlank = () => {
    setCarrierId('')
    setPolId('')
    setPodId('')
    setEquipmentId('')
    setCategoryId('')
    setCommodityId('')
    setCurrency('USD')
    setPricingMode('ITEMIZED')
    setEffectiveDate('')
    setExpiryDate('')
    setFtCombined('')
    setFtDem('')
    setFtDet('')
    setWeightVal('')
    setWeightUnit('MT')
    setLoadPortAgentId('')
    setLoadPortAgentName('')
    setRemarks('')
    setRevisionReason('')
    setCharges({})
  }

  useEffect(() => {
    Promise.all([
      apiRequest('/api/v1/masters/carriers'),
      apiRequest('/api/v1/masters/ports'),
      apiRequest('/api/v1/masters/load-port-agents'),
      apiRequest('/api/v1/masters/reference'),
    ]).then(([c, p, a, r]) => {
      setCarriers(c)
      setPorts(p)
      setAgents(a)
      setRefData(r)
    })
  }, [reviseSeriesId])

  useEffect(() => {
    if (!reviseSeriesId) return
    apiRequest(`/api/v1/rates/${reviseSeriesId}`).then((data) => {
      const latest = data.versions?.[0]
      if (!latest) return
      setCarrierId(latest.carrier.id)
      setPolId(latest.pol.id)
      setPodId(latest.pod.id)
      setEquipmentId(latest.equipment_type.id)
      setCategoryId(latest.rate_category.id)
      setCommodityId(latest.commodity.id)
      setCurrency(latest.primary_currency_code)
      setPricingMode(latest.pricing_mode)
      setEffectiveDate(latest.effective_date)
      setExpiryDate(latest.expiry_date)
      setFtCombined(latest.free_time_combined_days?.toString() || '')
      setFtDem(latest.free_time_demurrage_days?.toString() || '')
      setFtDet(latest.free_time_detention_days?.toString() || '')
      setWeightVal(latest.container_weight_value || '')
      setWeightUnit(latest.container_weight_unit || 'MT')
      setLoadPortAgentId(latest.load_port_agent_id || '')
      setLoadPortAgentName(latest.load_port_agent_name || '')
      setRemarks(latest.remarks || '')
      const map: Record<string, string> = {}
      for (const ch of latest.charges || []) {
        if (ch.raw_amount !== null) map[ch.charge_code] = ch.raw_amount
      }
      setCharges(map)
    })
  }, [reviseSeriesId])

  const isAutoLumpsum = pricingMode === 'ITEMIZED'

  // Exact cent-safe sum of all non-lumpsum itemized charges
  const computedItemizedTotal = () => {
    let cents = 0
    let hasAny = false
    for (const c of CHARGE_CODES) {
      if (c.code === 'LUMPSUM') continue
      const raw = charges[c.code]
      if (raw !== undefined && raw.trim() !== '') {
        const num = Number(raw)
        if (Number.isFinite(num) && num >= 0) {
          cents += Math.round(num * 100)
          hasAny = true
        }
      }
    }
    return hasAny ? (cents / 100).toFixed(2) : ''
  }

  const autoLumpsumValue = computedItemizedTotal()

  const handleSubmit = async (e: React.FormEvent, saveAsDraft = false) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setWarnings([])
    setSaving(true)

    const chargeList = CHARGE_CODES.map((c) => {
      const val = c.code === 'LUMPSUM' && isAutoLumpsum ? autoLumpsumValue : charges[c.code]
      return {
        charge_code: c.code,
        amount: val && val.trim() !== '' ? val.trim() : null,
        currency_code: currency,
      }
    })

    try {
      if (reviseSeriesId) {
        const res = await apiRequest(`/api/v1/rates/${reviseSeriesId}/revisions`, {
          method: 'POST',
          body: JSON.stringify({
            revision_reason: revisionReason,
            primary_currency_code: currency,
            effective_date: effectiveDate,
            expiry_date: expiryDate,
            pricing_mode: pricingMode,
            free_time_combined_days: ftCombined ? parseInt(ftCombined, 10) : null,
            free_time_demurrage_days: ftDem ? parseInt(ftDem, 10) : null,
            free_time_detention_days: ftDet ? parseInt(ftDet, 10) : null,
            container_weight_value: weightVal ? weightVal : null,
            container_weight_unit: weightUnit,
            load_port_agent_id: loadPortAgentId || null,
            load_port_agent_name: loadPortAgentId ? null : loadPortAgentName.trim(),
            remarks,
            save_as_draft: saveAsDraft,
            charges: chargeList,
          }),
        })
        resetFormBlank()
        navigate('/history', {
          replace: true,
          state: { notice: `Revision v${res.rate.version_no} saved. Previous version preserved in history.` },
        })
      } else {
        if (!carrierId || !polId || !podId || !equipmentId || !categoryId || !commodityId || !effectiveDate || !expiryDate) {
          setError('Complete all required fields (Carrier, POL, POD, Equipment, Category, Commodity, Effective Date, Expiry Date).')
          setSaving(false)
          return
        }
        const res = await apiRequest('/api/v1/rates', {
          method: 'POST',
          body: JSON.stringify({
            carrier_id: carrierId,
            pol_id: polId,
            pod_id: podId,
            equipment_type_id: equipmentId,
            rate_category_id: categoryId,
            commodity_id: commodityId,
            primary_currency_code: currency,
            effective_date: effectiveDate,
            expiry_date: expiryDate,
            pricing_mode: pricingMode,
            free_time_combined_days: ftCombined ? parseInt(ftCombined, 10) : null,
            free_time_demurrage_days: ftDem ? parseInt(ftDem, 10) : null,
            free_time_detention_days: ftDet ? parseInt(ftDet, 10) : null,
            container_weight_value: weightVal ? weightVal : null,
            container_weight_unit: weightUnit,
            load_port_agent_id: loadPortAgentId || null,
            load_port_agent_name: loadPortAgentId ? null : (loadPortAgentName.trim() || null),
            remarks,
            save_as_draft: saveAsDraft,
            charges: chargeList,
          }),
        })
        const saved = res.rate
        resetFormBlank()
        setMessage(
          `Rate saved (${saved.status}, v${saved.version_no}): ${saved.carrier.name} | ${saved.pol.name} -> ${saved.pod.name} | ${saved.equipment_type.display_name}. Form cleared for next entry.`
        )
        setWarnings(res.warnings || [])
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">
            {reviseSeriesId ? 'Revise Existing Freight Rate' : 'Enter New Freight Rate'}
          </h1>
          <p className="text-xs text-slate-500">
            {reviseSeriesId
              ? 'Creates a new linked version. Historical records are never overwritten.'
              : 'Staff identity and entry timestamp are recorded automatically from your authenticated account.'}
          </p>
        </div>
        {reviseSeriesId && (
          <button type="button" onClick={() => navigate('/history')} className="btn-secondary">Back to History</button>
        )}
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      {message && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{message}</div>}
      {warnings.map((w, i) => (
        <div key={i} className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{w}</div>
      ))}

      <form onSubmit={(e) => handleSubmit(e, false)} className="card space-y-5 p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Carrier *</label>
            <SearchableSelect
              disabled={!!reviseSeriesId}
              options={carriers.map((c) => ({ value: c.id, label: c.name, sublabel: c.scac_code || '' }))}
              value={carrierId}
              onChange={setCarrierId}
              placeholder="Select shipping line..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Port of Loading (POL) *</label>
            <SearchableSelect
              disabled={!!reviseSeriesId}
              options={ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country }))}
              value={polId}
              onChange={setPolId}
              placeholder="Select POL..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Port of Destination (POD) *</label>
            <SearchableSelect
              disabled={!!reviseSeriesId}
              options={ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country }))}
              value={podId}
              onChange={setPodId}
              placeholder="Select POD..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Equipment Type *</label>
            <select required disabled={!!reviseSeriesId} className="input-field" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">Select equipment...</option>
              {refData?.equipment_types.map((eq: any) => (
                <option key={eq.id} value={eq.id}>{eq.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Rate Category *</label>
            <select required disabled={!!reviseSeriesId} className="input-field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Select category...</option>
              {refData?.rate_categories.map((rc: any) => (
                <option key={rc.id} value={rc.id}>{rc.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Commodity *</label>
            <select required disabled={!!reviseSeriesId} className="input-field" value={commodityId} onChange={(e) => setCommodityId(e.target.value)}>
              <option value="">Select commodity...</option>
              {refData?.commodities.map((cm: any) => (
                <option key={cm.id} value={cm.id}>{cm.name}{cm.is_restricted ? ' (Restricted)' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Currency *</label>
            <select className="input-field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {refData?.currencies.map((cc: any) => (
                <option key={cc.code} value={cc.code}>{cc.code} - {cc.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Effective Date *</label>
            <input required type="date" className="input-field" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Expiry Date *</label>
            <input required type="date" className="input-field" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-brand-navy">Freight Charges (Leave blank for Not Quoted; enter 0 if included)</h2>
            <select className="input-field w-56" value={pricingMode} onChange={(e) => setPricingMode(e.target.value)}>
              <option value="ITEMIZED">Itemized (Basic + Surcharges)</option>
              <option value="ALL_IN_LUMPSUM">All-In Lumpsum</option>
              <option value="ITEMIZED_PLUS_LUMPSUM">Itemized + Lumpsum</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {CHARGE_CODES.map((ch) => {
              const isAuto = ch.code === 'LUMPSUM' && isAutoLumpsum
              return (
                <div key={ch.code}>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {isAuto ? `Lumpsum (Auto-Total, ${currency})` : `${ch.label} (${currency})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    readOnly={isAuto}
                    placeholder={isAuto ? 'Auto' : 'N/Q'}
                    className={`input-field text-right tabular-nums ${isAuto ? 'bg-slate-100 font-semibold text-brand-navy' : ''}`}
                    value={isAuto ? autoLumpsumValue : (charges[ch.code] ?? '')}
                    onChange={(e) => {
                      if (isAuto) return
                      setCharges((prev) => ({ ...prev, [ch.code]: e.target.value }))
                    }}
                  />
                  {isAuto && (
                    <div className="mt-0.5 text-[10px] text-slate-500">Auto-sum of all charges</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 md:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Free Time (Combined days)</label>
            <input type="number" min="0" className="input-field" value={ftCombined} onChange={(e) => setFtCombined(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Demurrage Days</label>
            <input type="number" min="0" className="input-field" value={ftDem} onChange={(e) => setFtDem(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Detention Days</label>
            <input type="number" min="0" className="input-field" value={ftDet} onChange={(e) => setFtDet(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Container Weight</label>
            <input type="number" step="0.001" min="0" className="input-field" value={weightVal} onChange={(e) => setWeightVal(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Weight Unit</label>
            <select className="input-field" value={weightUnit} onChange={(e) => setWeightUnit(e.target.value)}>
              <option value="MT">MT</option>
              <option value="kg">kg</option>
              <option value="lbs">lbs</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Load Port Agent (from Master)</label>
            <SearchableSelect
              allowClear
              options={agents.map((a) => ({ value: a.id, label: a.name, sublabel: a.country || '' }))}
              value={loadPortAgentId}
              onChange={(val) => {
                setLoadPortAgentId(val)
                if (val) {
                  const found = agents.find((a) => a.id === val)
                  setLoadPortAgentName(found?.name || '')
                } else {
                  setLoadPortAgentName('')
                }
              }}
              placeholder="Select load port agent (optional)..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Or Enter Agent Name Manually</label>
            <input
              type="text"
              maxLength={160}
              disabled={!!loadPortAgentId}
              placeholder={loadPortAgentId ? 'Selected from master' : 'Enter agent name if not in master...'}
              className="input-field disabled:bg-slate-100"
              value={loadPortAgentName}
              onChange={(e) => setLoadPortAgentName(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Remarks</label>
          <textarea rows={2} className="input-field" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </div>

        {reviseSeriesId && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-brand-navy">Reason for Revision *</label>
            <input
              required
              type="text"
              placeholder="Explain why this rate is being revised..."
              className="input-field"
              value={revisionReason}
              onChange={(e) => setRevisionReason(e.target.value)}
            />
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button type="button" disabled={saving} onClick={(e) => handleSubmit(e, true)} className="btn-secondary">
            Save as Draft
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Saving...' : reviseSeriesId ? 'Publish Revision' : 'Publish Rate'}
          </button>
        </div>
      </form>
    </div>
  )
}
