import React, { useEffect, useId, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useMastersCache } from '../lib/mastersCache'
import { SearchableSelect } from '../components/SearchableSelect'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/Toast'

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
  const { getCarriers, getPorts, getAgents, getReference } = useMastersCache()
  const { notify } = useToast()
  const uid = useId()

  const [carriers, setCarriers] = useState<any[]>([])
  const [ports, setPorts] = useState<any[]>([])
  const [agents, setAgents] = useState<any[]>([])
  const [refData, setRefData] = useState<any>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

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
  const [isDirty, setIsDirty] = useState(false)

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
    setIsDirty(false)
  }

  const resetForNextEquipment = () => {
    setEquipmentId('')
    setCharges({})
    setIsDirty(false)
  }

  useEffect(() => {
    let active = true
    setInitialLoading(true)
    setLoadError('')
    Promise.all([getCarriers(false), getPorts(false), getAgents(false), getReference(false)])
      .then(async ([c, p, a, r]) => {
        if (!active) return
        setCarriers(c)
        setPorts(p)
        setAgents(a)
        setRefData(r)
        if (reviseSeriesId) {
          const data = await apiRequest(`/api/v1/rates/${reviseSeriesId}`)
          const latest = data.versions?.[0]
          if (!latest || !active) return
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
        }
      })
      .catch((err: any) => {
        if (active) setLoadError(err.message || 'Failed to load rate form data.')
      })
      .finally(() => {
        if (active) setInitialLoading(false)
      })
    return () => {
      active = false
    }
  }, [reviseSeriesId, getCarriers, getPorts, getAgents, getReference])

  useEffect(() => {
    if (!isDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

  const markDirty = () => {
    if (!isDirty) setIsDirty(true)
  }

  const isAutoLumpsum = pricingMode === 'ITEMIZED'

  // Exact cent-safe sum of all non-lumpsum itemized charges (unchanged business logic)
  const autoLumpsumValue = useMemo(() => {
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
  }, [charges])

  const summaryTotal = useMemo(() => {
    if (pricingMode === 'ITEMIZED') return autoLumpsumValue || '0.00'
    if (pricingMode === 'ALL_IN_LUMPSUM') return charges.LUMPSUM?.trim() || '0.00'
    // ITEMIZED_PLUS_LUMPSUM display sum
    let cents = 0
    for (const c of CHARGE_CODES) {
      const raw = charges[c.code]
      if (raw !== undefined && raw.trim() !== '') {
        const num = Number(raw)
        if (Number.isFinite(num) && num >= 0) cents += Math.round(num * 100)
      }
    }
    return (cents / 100).toFixed(2)
  }, [pricingMode, autoLumpsumValue, charges])

  const submitRate = async (opts: { saveAsDraft: boolean; keepRouteForNextEquip?: boolean }) => {
    setError('')
    setMessage('')
    setWarnings([])

    if (effectiveDate && expiryDate && expiryDate < effectiveDate) {
      setError('Expiry Date cannot be earlier than Effective Date.')
      return
    }
    if (reviseSeriesId && !revisionReason.trim()) {
      setError('Enter a reason for this revision before saving.')
      return
    }
    if (!reviseSeriesId) {
      if (!carrierId || !polId || !podId || !equipmentId || !categoryId || !commodityId || !effectiveDate || !expiryDate) {
        setError('Complete all required fields: Carrier, POL, POD, Equipment, Category, Commodity, Effective Date, and Expiry Date.')
        return
      }
    }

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
            revision_reason: revisionReason.trim(),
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
            save_as_draft: opts.saveAsDraft,
            charges: chargeList,
          }),
        })
        resetFormBlank()
        notify(`Revision v${res.rate.version_no} saved.`)
        navigate('/history', {
          replace: true,
          state: { notice: `Revision v${res.rate.version_no} saved. Previous version preserved in history.` },
        })
      } else {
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
            save_as_draft: opts.saveAsDraft,
            charges: chargeList,
          }),
        })
        const saved = res.rate
        if (opts.keepRouteForNextEquip) {
          resetForNextEquipment()
          setMessage(
            `Saved ${saved.equipment_type.display_name} (${saved.status}, v${saved.version_no}) for ${saved.carrier.name} (${saved.pol.name} → ${saved.pod.name}). Route and dates kept; select the next equipment type.`
          )
        } else {
          resetFormBlank()
          setMessage(
            `Rate saved (${saved.status}, v${saved.version_no}): ${saved.carrier.name} | ${saved.pol.name} → ${saved.pod.name} | ${saved.equipment_type.display_name}. Form cleared for next entry.`
          )
        }
        notify(`Rate saved: ${saved.carrier.name} (${saved.equipment_type.display_name}).`)
        setWarnings(res.warnings || [])
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } catch (err: any) {
      setError(err.message || 'Unable to save freight rate.')
    } finally {
      setSaving(false)
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    submitRate({ saveAsDraft: false })
  }

  const carrierOptions = useMemo(
    () => carriers.map((c) => ({ value: c.id, label: c.name, sublabel: c.scac_code || '' })),
    [carriers]
  )
  const portOptions = useMemo(
    () => ports.map((p) => ({ value: p.id, label: p.name, sublabel: p.country })),
    [ports]
  )
  const agentOptions = useMemo(
    () => agents.map((a) => ({ value: a.id, label: a.name, sublabel: a.country || '' })),
    [agents]
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title={reviseSeriesId ? 'Revise Existing Freight Rate' : 'Enter New Freight Rate'}
        breadcrumbs={
          reviseSeriesId
            ? [{ label: 'Rate History', to: '/history' }, { label: 'Revise Rate' }]
            : undefined
        }
        description={
          reviseSeriesId
            ? 'Creates a new linked version. Previous rate versions are never overwritten.'
            : 'Staff identity and entry timestamp are recorded automatically from your account.'
        }
        actions={
          reviseSeriesId && (
            <button type="button" onClick={() => navigate('/history')} className="btn-secondary">
              Back to History
            </button>
          )
        }
      />

      {loadError && <ErrorState message={loadError} />}
      {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}
      {message && <Alert tone="ok" onDismiss={() => setMessage('')}>{message}</Alert>}
      {warnings.map((w, i) => (
        <Alert key={i} tone="warn">{w}</Alert>
      ))}

      {initialLoading ? (
        <LoadingState label="Loading rate entry form..." rows={8} />
      ) : (
        <form onSubmit={handleFormSubmit} className="card space-y-6 p-4 sm:p-5">
          {/* Section A: Route & Metadata */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-brand-navy">Route & Rate Details</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor={`${uid}-carrier`} className="mb-1 block text-xs font-medium text-slate-700">Carrier *</label>
                <SearchableSelect
                  id={`${uid}-carrier`}
                  required
                  disabled={!!reviseSeriesId}
                  options={carrierOptions}
                  value={carrierId}
                  onChange={(v) => { setCarrierId(v); markDirty() }}
                  placeholder="Select shipping line..."
                />
              </div>
              <div>
                <label htmlFor={`${uid}-pol`} className="mb-1 block text-xs font-medium text-slate-700">Port of Loading (POL) *</label>
                <SearchableSelect
                  id={`${uid}-pol`}
                  required
                  disabled={!!reviseSeriesId}
                  options={portOptions}
                  value={polId}
                  onChange={(v) => { setPolId(v); markDirty() }}
                  placeholder="Select POL..."
                />
              </div>
              <div>
                <label htmlFor={`${uid}-pod`} className="mb-1 block text-xs font-medium text-slate-700">Port of Destination (POD) *</label>
                <SearchableSelect
                  id={`${uid}-pod`}
                  required
                  disabled={!!reviseSeriesId}
                  options={portOptions}
                  value={podId}
                  onChange={(v) => { setPodId(v); markDirty() }}
                  placeholder="Select POD..."
                />
              </div>
              <div>
                <label htmlFor={`${uid}-equip`} className="mb-1 block text-xs font-medium text-slate-700">Equipment Type *</label>
                <select id={`${uid}-equip`} required disabled={!!reviseSeriesId} className="input-field" value={equipmentId} onChange={(e) => { setEquipmentId(e.target.value); markDirty() }}>
                  <option value="">Select equipment...</option>
                  {refData?.equipment_types.map((eq: any) => (
                    <option key={eq.id} value={eq.id}>{eq.display_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${uid}-cat`} className="mb-1 block text-xs font-medium text-slate-700">Rate Category *</label>
                <select id={`${uid}-cat`} required disabled={!!reviseSeriesId} className="input-field" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); markDirty() }}>
                  <option value="">Select category...</option>
                  {refData?.rate_categories.map((rc: any) => (
                    <option key={rc.id} value={rc.id}>{rc.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${uid}-comm`} className="mb-1 block text-xs font-medium text-slate-700">Commodity *</label>
                <select id={`${uid}-comm`} required disabled={!!reviseSeriesId} className="input-field" value={commodityId} onChange={(e) => { setCommodityId(e.target.value); markDirty() }}>
                  <option value="">Select commodity...</option>
                  {refData?.commodities.map((cm: any) => (
                    <option key={cm.id} value={cm.id}>{cm.name}{cm.is_restricted ? ' (Restricted)' : ''}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${uid}-ccy`} className="mb-1 block text-xs font-medium text-slate-700">Currency *</label>
                <select id={`${uid}-ccy`} className="input-field" value={currency} onChange={(e) => { setCurrency(e.target.value); markDirty() }}>
                  {refData?.currencies.map((cc: any) => (
                    <option key={cc.code} value={cc.code}>{cc.code} - {cc.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${uid}-eff`} className="mb-1 block text-xs font-medium text-slate-700">Effective Date *</label>
                <input id={`${uid}-eff`} required type="date" className="input-field font-code" value={effectiveDate} onChange={(e) => { setEffectiveDate(e.target.value); markDirty() }} />
              </div>
              <div>
                <label htmlFor={`${uid}-exp`} className="mb-1 block text-xs font-medium text-slate-700">Expiry Date *</label>
                <input id={`${uid}-exp`} required type="date" min={effectiveDate || undefined} className="input-field font-code" value={expiryDate} onChange={(e) => { setExpiryDate(e.target.value); markDirty() }} />
              </div>
            </div>
          </section>

          {/* Section B: Pricing Mode & Charges */}
          <section className="space-y-3 border-t border-surface-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-brand-navy">Freight Charges</h2>
                <p className="text-xs font-medium text-slate-600">
                  Leave blank for Not Quoted (<span className="font-code">N/Q</span>). Enter <span className="font-code">0</span> if included.
                </p>
              </div>
              <div className="w-full sm:w-60">
                <label htmlFor={`${uid}-pmode`} className="sr-only">Pricing Mode</label>
                <select id={`${uid}-pmode`} className="input-field" value={pricingMode} onChange={(e) => { setPricingMode(e.target.value); markDirty() }}>
                  <option value="ITEMIZED">Itemized (Basic + Surcharges)</option>
                  <option value="ALL_IN_LUMPSUM">All-In Lumpsum</option>
                  <option value="ITEMIZED_PLUS_LUMPSUM">Itemized + Lumpsum</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {CHARGE_CODES.map((ch) => {
                const isAuto = ch.code === 'LUMPSUM' && isAutoLumpsum
                return (
                  <div key={ch.code} className={ch.code === 'LUMPSUM' ? 'sm:col-span-2 lg:col-span-2' : ''}>
                    <label htmlFor={`${uid}-ch-${ch.code}`} className="mb-1 block text-xs font-medium text-slate-700">
                      {isAuto ? `Lumpsum (Auto, ${currency})` : `${ch.label} (${currency})`}
                    </label>
                    <input
                      id={`${uid}-ch-${ch.code}`}
                      type="number"
                      step="0.01"
                      min="0"
                      readOnly={isAuto}
                      placeholder={isAuto ? 'Auto' : 'N/Q'}
                      className={`input-field text-right tabular-nums ${isAuto ? 'bg-surface-muted font-semibold text-brand-navy' : ''}`}
                      value={isAuto ? autoLumpsumValue : (charges[ch.code] ?? '')}
                      onChange={(e) => {
                        if (isAuto) return
                        markDirty()
                        setCharges((prev) => ({ ...prev, [ch.code]: e.target.value }))
                      }}
                    />
                    {isAuto && (
                      <div className="mt-1 text-xs font-medium text-slate-600">Auto-sum of charges</div>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          {/* Section C: Free Time & Container Weight */}
          <section className="space-y-3 border-t border-surface-line pt-5">
            <h2 className="text-sm font-semibold text-brand-navy">Free Time & Container Weight</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5">
              <div>
                <label htmlFor={`${uid}-ft-comb`} className="mb-1 block text-xs font-medium text-slate-700">Combined Days</label>
                <input id={`${uid}-ft-comb`} type="number" min="0" className="input-field tabular-nums" value={ftCombined} onChange={(e) => { setFtCombined(e.target.value); markDirty() }} />
              </div>
              <div>
                <label htmlFor={`${uid}-ft-dem`} className="mb-1 block text-xs font-medium text-slate-700">Demurrage Days</label>
                <input id={`${uid}-ft-dem`} type="number" min="0" className="input-field tabular-nums" value={ftDem} onChange={(e) => { setFtDem(e.target.value); markDirty() }} />
              </div>
              <div>
                <label htmlFor={`${uid}-ft-det`} className="mb-1 block text-xs font-medium text-slate-700">Detention Days</label>
                <input id={`${uid}-ft-det`} type="number" min="0" className="input-field tabular-nums" value={ftDet} onChange={(e) => { setFtDet(e.target.value); markDirty() }} />
              </div>
              <div>
                <label htmlFor={`${uid}-wt-val`} className="mb-1 block text-xs font-medium text-slate-700">Container Weight</label>
                <input id={`${uid}-wt-val`} type="number" step="0.001" min="0" className="input-field tabular-nums" value={weightVal} onChange={(e) => { setWeightVal(e.target.value); markDirty() }} />
              </div>
              <div>
                <label htmlFor={`${uid}-wt-unit`} className="mb-1 block text-xs font-medium text-slate-700">Weight Unit</label>
                <select id={`${uid}-wt-unit`} className="input-field" value={weightUnit} onChange={(e) => { setWeightUnit(e.target.value); markDirty() }}>
                  <option value="MT">MT</option>
                  <option value="kg">kg</option>
                  <option value="lbs">lbs</option>
                </select>
              </div>
            </div>
          </section>

          {/* Section D: Load Port Agent & Remarks */}
          <section className="space-y-4 border-t border-surface-line pt-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor={`${uid}-agent`} className="mb-1 block text-xs font-medium text-slate-700">
                  Load Port Agent (Optional)
                </label>
                <SearchableSelect
                  id={`${uid}-agent`}
                  allowClear
                  options={agentOptions}
                  value={loadPortAgentId}
                  customValue={!loadPortAgentId ? loadPortAgentName : ''}
                  onChange={(val) => {
                    setLoadPortAgentId(val)
                    if (val) {
                      const found = agents.find((a) => a.id === val)
                      setLoadPortAgentName(found?.name || '')
                    } else {
                      setLoadPortAgentName('')
                    }
                    markDirty()
                  }}
                  onCreateCustom={(manualText) => {
                    setLoadPortAgentId('')
                    setLoadPortAgentName(manualText)
                    markDirty()
                  }}
                  placeholder="Select from master or type manual name..."
                />
                <p className="mt-1 text-xs font-medium text-slate-600">
                  {loadPortAgentId
                    ? 'Linked to Load Port Agents master.'
                    : loadPortAgentName
                    ? 'Stored as manual agent name for this rate.'
                    : 'Type inside the search box to use a one-off manual name.'}
                </p>
              </div>
              <div>
                <label htmlFor={`${uid}-remarks`} className="mb-1 block text-xs font-medium text-slate-700">Remarks</label>
                <textarea id={`${uid}-remarks`} rows={2} className="input-field" value={remarks} onChange={(e) => { setRemarks(e.target.value); markDirty() }} />
              </div>
            </div>

            {reviseSeriesId && (
              <div>
                <label htmlFor={`${uid}-reason`} className="mb-1 block text-xs font-semibold text-brand-navy">
                  Reason for Revision *
                </label>
                <input
                  id={`${uid}-reason`}
                  required
                  type="text"
                  placeholder="Explain why this rate is being revised..."
                  className="input-field"
                  value={revisionReason}
                  onChange={(e) => { setRevisionReason(e.target.value); markDirty() }}
                />
              </div>
            )}
          </section>

          {/* Live Summary & Actions */}
          <div className="space-y-3 border-t border-surface-line pt-4">
            {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md bg-surface px-4 py-3">
              <div className="text-xs font-medium text-slate-700">
                <span className="font-semibold text-brand-navy">Summary:</span>{' '}
                {pricingMode === 'ITEMIZED'
                  ? 'Itemized (Auto Lumpsum)'
                  : pricingMode === 'ALL_IN_LUMPSUM'
                  ? 'All-In Lumpsum'
                  : 'Itemized + Lumpsum'}
              </div>
              <div className="text-right">
                <span className="text-xs font-medium text-slate-600">Calculated Total: </span>
                <span className="font-code text-base font-bold text-brand-navy">
                  {currency} {summaryTotal}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                {!reviseSeriesId && isDirty && (
                  <button type="button" disabled={saving} onClick={resetFormBlank} className="btn-secondary">
                    Clear Form
                  </button>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => submitRate({ saveAsDraft: true })}
                  className="btn-secondary"
                >
                  Save as Draft
                </button>
                {!reviseSeriesId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitRate({ saveAsDraft: false, keepRouteForNextEquip: true })}
                    className="btn-accent"
                  >
                    {saving ? 'Saving...' : 'Save & Add Another Equipment'}
                  </button>
                )}
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : reviseSeriesId ? 'Publish Revision' : 'Publish Rate'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
