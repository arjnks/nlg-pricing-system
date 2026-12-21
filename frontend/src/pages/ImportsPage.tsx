import React, { useEffect, useState } from 'react'
import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { apiRequest, downloadFile } from '../lib/api'

const MAP_TARGETS = [
  { key: 'carrier', label: 'Carrier' },
  { key: 'pol', label: 'POL' },
  { key: 'pol_country', label: 'POL Country' },
  { key: 'pod', label: 'POD' },
  { key: 'pod_country', label: 'POD Country' },
  { key: 'equipment', label: 'Equipment (Flat)' },
  { key: 'rate_category', label: 'Rate Category' },
  { key: 'currency', label: 'Currency' },
  { key: 'commodity', label: 'Commodity' },
  { key: 'effective_date', label: 'Effective Date' },
  { key: 'expiry_date', label: 'Expiry Date' },
  { key: 'charge:BASIC', label: 'Basic Freight' },
  { key: 'charge:BAF', label: 'BAF' },
  { key: 'charge:CAF', label: 'CAF' },
  { key: 'charge:WRS', label: 'WRS' },
  { key: 'charge:PSS', label: 'PSS' },
  { key: 'charge:GRI', label: 'GRI' },
  { key: 'charge:LSS', label: 'LSS' },
  { key: 'charge:EBS', label: 'EBS' },
  { key: 'charge:LUMPSUM', label: 'Lumpsum' },
  { key: 'load_port_agent_name', label: 'Load Port Agent' },
  { key: 'matrix_equip:20GP', label: "Matrix 20' Rate" },
  { key: 'matrix_equip:40GP', label: "Matrix 40' Rate" },
  { key: 'matrix_equip:40HC', label: "Matrix 40' HC Rate" },
]

export function ImportsPage() {
  const [batches, setBatches] = useState<any[]>([])
  const [profiles, setProfiles] = useState<any[]>([])
  const [carriers, setCarriers] = useState<any[]>([])

  const [selectedProfileId, setSelectedProfileId] = useState('')
  const [selectedCarrierId, setSelectedCarrierId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)

  const [preview, setPreview] = useState<any>(null)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [headerRow, setHeaderRow] = useState(1)
  const [layoutMode, setLayoutMode] = useState('FLAT_ROW')
  const [saveProfileName, setSaveProfileName] = useState('')
  const [includeDupes, setIncludeDupes] = useState(false)
  const [commitMode, setCommitMode] = useState('PARTIAL_VALID_ONLY')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadMeta = async () => {
    const [b, p, c] = await Promise.all([
      apiRequest('/api/v1/imports'),
      apiRequest('/api/v1/imports/profiles'),
      apiRequest('/api/v1/masters/carriers'),
    ])
    setBatches(b.items || [])
    setProfiles(p.items || [])
    setCarriers(c)
  }

  useEffect(() => {
    loadMeta()
  }, [])

  const openPreview = async (batchId: string) => {
    const data = await apiRequest(`/api/v1/imports/${batchId}/preview`)
    setPreview(data)
    setMapping(data.batch.applied_mapping || {})
    setCommitMode(data.batch.commit_mode || 'PARTIAL_VALID_ONLY')
  }

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return
    setError('')
    setMessage('')
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      if (selectedProfileId) fd.append('profile_id', selectedProfileId)
      if (selectedCarrierId) fd.append('carrier_id', selectedCarrierId)
      const batch = await apiRequest('/api/v1/imports/upload', { method: 'POST', body: fd })
      await openPreview(batch.id)
      await loadMeta()
      setMessage(`Uploaded '${batch.original_filename}'. Review validation preview before confirming.`)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }

  const handleRemap = async () => {
    if (!preview) return
    setError('')
    try {
      await apiRequest(`/api/v1/imports/${preview.batch.id}/mapping`, {
        method: 'PUT',
        body: JSON.stringify({
          column_mapping: mapping,
          header_row: headerRow,
          layout_mode: layoutMode,
          forced_carrier_id: selectedCarrierId || null,
          save_profile_name: saveProfileName || null,
          defaults: { rate_category: 'SPOT', commodity: 'GENERAL' },
        }),
      })
      await openPreview(preview.batch.id)
      await loadMeta()
      setMessage('Mapping re-applied and rows re-validated.')
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleConfirm = async () => {
    if (!preview) return
    setError('')
    try {
      const res = await apiRequest(`/api/v1/imports/${preview.batch.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ include_duplicates: includeDupes, commit_mode: commitMode }),
      })
      setMessage(`Import complete: ${res.success_rows} saved, ${res.failed_rows} failed (${res.status}).`)
      await openPreview(preview.batch.id)
      await loadMeta()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleCancel = async () => {
    if (!preview) return
    await apiRequest(`/api/v1/imports/${preview.batch.id}/cancel`, { method: 'POST' })
    setMessage('Batch cancelled. No rates were inserted.')
    setPreview(null)
    await loadMeta()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Bulk Excel Import Engine</h1>
          <p className="text-xs text-slate-500">Supports NLG Standard Template and configurable carrier-specific flat or equipment-matrix Excel layouts.</p>
        </div>
        <button
          type="button"
          onClick={() => downloadFile('/api/v1/imports/template', 'NLG_Standard_Rate_Import_Template.xlsx')}
          className="btn-secondary"
        >
          <Download className="h-4 w-4 text-emerald-700" />
          Download Standard Template
        </button>
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      {message && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{message}</div>}

      <form onSubmit={handleUpload} className="card p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Excel File (.xlsx) *</label>
            <input type="file" accept=".xlsx,.xlsm" required onChange={(e) => setFile(e.target.files?.[0] || null)} className="input-field py-1.5" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Mapping Profile (Optional)</label>
            <select className="input-field" value={selectedProfileId} onChange={(e) => setSelectedProfileId(e.target.value)}>
              <option value="">Auto-detect profile</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (v{p.profile_version}, {p.layout_mode})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Force Carrier (Optional)</label>
            <select className="input-field" value={selectedCarrierId} onChange={(e) => setSelectedCarrierId(e.target.value)}>
              <option value="">Read from sheet</option>
              {carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={uploading || !file} className="btn-primary w-full">
              <Upload className="h-4 w-4" />
              {uploading ? 'Validating...' : 'Upload & Preview'}
            </button>
          </div>
        </div>
      </form>

      {preview && (
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-sm font-bold text-brand-navy">Preview: {preview.batch.original_filename}</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                Total: {preview.batch.total_rows} | Valid: <span className="font-semibold text-emerald-700">{preview.batch.valid_rows}</span> | Duplicates: <span className="font-semibold text-amber-700">{preview.batch.duplicate_rows}</span> | Errors: <span className="font-semibold text-red-700">{preview.batch.failed_rows}</span> | Status: {preview.batch.status}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => downloadFile(`/api/v1/imports/${preview.batch.id}/errors.xlsx`, `NLG_Import_Validation_${preview.batch.id.slice(0, 8)}.xlsx`)}
                className="btn-secondary text-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Error Report (.xlsx)
              </button>
              {preview.batch.status === 'VALIDATED' && (
                <>
                  <button type="button" onClick={handleCancel} className="btn-secondary text-xs">Cancel</button>
                  <button type="button" onClick={handleConfirm} className="btn-accent text-xs">Confirm Import</button>
                </>
              )}
            </div>
          </div>

          {preview.batch.status === 'VALIDATED' && (
            <div className="space-y-3 rounded-md bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <span>Commit Mode:</span>
                  <select className="input-field w-48 py-1 text-xs" value={commitMode} onChange={(e) => setCommitMode(e.target.value)}>
                    <option value="PARTIAL_VALID_ONLY">Import Valid Rows Only</option>
                    <option value="ALL_OR_NOTHING">Reject File If Any Error</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={includeDupes} onChange={(e) => setIncludeDupes(e.target.checked)} />
                  Import duplicate-flagged rows
                </label>
              </div>
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold text-brand-navy">Adjust Column Mapping / Layout / Save Carrier Profile</summary>
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px]">Header Row #</label>
                      <input type="number" min={1} className="input-field py-1 text-xs" value={headerRow} onChange={(e) => setHeaderRow(parseInt(e.target.value || '1', 10))} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px]">Layout Mode</label>
                      <select className="input-field py-1 text-xs" value={layoutMode} onChange={(e) => setLayoutMode(e.target.value)}>
                        <option value="FLAT_ROW">Flat Row (1 row = 1 rate)</option>
                        <option value="EQUIPMENT_MATRIX">Equipment Matrix (cols = 20'/40'/40'HC)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px]">Save As Reusable Profile Name</label>
                      <input type="text" placeholder="e.g., Maersk Asia Sheet" className="input-field py-1 text-xs" value={saveProfileName} onChange={(e) => setSaveProfileName(e.target.value)} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    {MAP_TARGETS.map((t) => (
                      <div key={t.key}>
                        <label className="mb-0.5 block text-[10px] text-slate-600">{t.label}</label>
                        <select
                          className="input-field py-1 text-xs"
                          value={mapping[t.key] || ''}
                          onChange={(e) => setMapping((prev) => ({ ...prev, [t.key]: e.target.value }))}
                        >
                          <option value="">-- unmapped --</option>
                          {(preview.batch.detected_headers || []).filter(Boolean).map((h: string) => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={handleRemap} className="btn-primary text-xs">Re-Apply Mapping & Re-Validate</button>
                </div>
              </details>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-2 py-2">Row</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Carrier</th>
                  <th className="px-2 py-2">Route</th>
                  <th className="px-2 py-2">Equip</th>
                  <th className="px-2 py-2">CCY</th>
                  <th className="px-2 py-2">Validity</th>
                  <th className="px-2 py-2">Validation Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-2 py-1.5 tabular-nums">{r.source_row_no}</td>
                    <td className="px-2 py-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        r.validation_status === 'VALID' || r.validation_status === 'IMPORTED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : r.validation_status === 'WARNING_DUPLICATE'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {r.validation_status}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">{r.normalized_payload?.carrier_name || '-'}</td>
                    <td className="px-2 py-1.5">{r.normalized_payload?.pol_name || '?'} → {r.normalized_payload?.pod_name || '?'}</td>
                    <td className="px-2 py-1.5">{r.normalized_payload?.equipment_name || '-'}</td>
                    <td className="px-2 py-1.5">{r.normalized_payload?.primary_currency_code || '-'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.normalized_payload?.effective_date || '?'} to {r.normalized_payload?.expiry_date || '?'}</td>
                    <td className="px-2 py-1.5 text-red-700">
                      {(r.errors || []).map((e: any, i: number) => <div key={i}>{e.message}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card p-4">
        <h2 className="mb-3 text-sm font-semibold text-brand-navy">Import Batch History</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-2">File</th>
                <th className="py-2 pr-2">Uploaded By</th>
                <th className="py-2 pr-2">Status</th>
                <th className="py-2 pr-2 text-right">Total</th>
                <th className="py-2 pr-2 text-right">OK</th>
                <th className="py-2 pr-2 text-right">Failed</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.length === 0 ? (
                <tr><td colSpan={7} className="py-4 text-center text-slate-500">No imports yet.</td></tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 pr-2 font-medium">{b.original_filename}</td>
                    <td className="py-2 pr-2">{b.uploaded_by}</td>
                    <td className="py-2 pr-2"><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">{b.status}</span></td>
                    <td className="py-2 pr-2 text-right tabular-nums">{b.total_rows}</td>
                    <td className="py-2 pr-2 text-right tabular-nums text-emerald-700">{b.success_rows}</td>
                    <td className="py-2 pr-2 text-right tabular-nums text-red-700">{b.failed_rows}</td>
                    <td className="py-2">
                      <button type="button" onClick={() => openPreview(b.id)} className="text-brand-navy hover:underline">View</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
