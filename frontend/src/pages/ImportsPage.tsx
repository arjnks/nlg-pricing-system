import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Download, FileSpreadsheet, SlidersHorizontal, Upload } from 'lucide-react'
import { apiRequest, downloadFile } from '../lib/api'
import { useMastersCache } from '../lib/mastersCache'
import { MiddleTruncate } from '../components/MiddleTruncate'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Pagination } from '../components/ui/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useToast } from '../components/ui/Toast'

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

type RowFilter = 'ALL' | 'VALID' | 'WARNING_DUPLICATE' | 'ERROR'

export function ImportsPage() {
  const { getCarriers } = useMastersCache()
  const { notify } = useToast()
  const uid = useId()

  const [batches, setBatches] = useState<any[]>([])
  const [profiles, setProfiles] = useState<any[]>([])
  const [carriers, setCarriers] = useState<any[]>([])
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [metaError, setMetaError] = useState('')

  const [selectedProfileId, setSelectedProfileId] = useState('')
  const [selectedCarrierId, setSelectedCarrierId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [preview, setPreview] = useState<any>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [rowFilter, setRowFilter] = useState<RowFilter>('ALL')
  const [showMapping, setShowMapping] = useState(false)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [headerRow, setHeaderRow] = useState(1)
  const [layoutMode, setLayoutMode] = useState('FLAT_ROW')
  const [saveProfileName, setSaveProfileName] = useState('')
  const [includeDupes, setIncludeDupes] = useState(false)
  const [commitMode, setCommitMode] = useState('PARTIAL_VALID_ONLY')
  const [remapping, setRemapping] = useState(false)

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)

  const [batchPage, setBatchPage] = useState(1)
  const [batchPageSize, setBatchPageSize] = useState(15)

  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadMeta = useCallback(async () => {
    setMetaError('')
    setLoadingMeta(true)
    try {
      const [b, p, c] = await Promise.all([
        apiRequest('/api/v1/imports'),
        apiRequest('/api/v1/imports/profiles'),
        getCarriers(false),
      ])
      setBatches(b.items || [])
      setProfiles(p.items || [])
      setCarriers(c)
    } catch (err: any) {
      setMetaError(err.message || 'Unable to load import metadata.')
    } finally {
      setLoadingMeta(false)
    }
  }, [getCarriers])

  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  const openPreview = async (batchId: string) => {
    setError('')
    setPreviewLoading(true)
    try {
      const data = await apiRequest(`/api/v1/imports/${batchId}/preview`)
      setPreview(data)
      setMapping(data.batch.applied_mapping || {})
      setCommitMode(data.batch.commit_mode || 'PARTIAL_VALID_ONLY')
      setRowFilter('ALL')
    } catch (err: any) {
      setError(err.message || 'Failed to load batch preview.')
    } finally {
      setPreviewLoading(false)
    }
  }

  const acceptFile = (f: File | null) => {
    if (!f) {
      setFile(null)
      return
    }
    if (!/\.(xlsx|xlsm)$/i.test(f.name)) {
      setError('Only .xlsx and .xlsm Excel files are supported.')
      return
    }
    if (f.size > 20 * 1024 * 1024) {
      setError('File exceeds the 20 MB upload limit.')
      return
    }
    setError('')
    setFile(f)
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
      notify('File uploaded and validated.')
    } catch (err: any) {
      setError(err.message || 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleRemap = async () => {
    if (!preview) return
    setError('')
    setRemapping(true)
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
      notify('Mapping updated.')
    } catch (err: any) {
      setError(err.message || 'Failed to apply column mapping.')
    } finally {
      setRemapping(false)
    }
  }

  const handleConfirm = async () => {
    if (!preview) return
    setError('')
    setActionBusy(true)
    try {
      const res = await apiRequest(`/api/v1/imports/${preview.batch.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ include_duplicates: includeDupes, commit_mode: commitMode }),
      })
      setConfirmOpen(false)
      setMessage(`Import complete: ${res.success_rows} saved, ${res.failed_rows} failed (${res.status}).`)
      notify(`Imported ${res.success_rows} rate row(s).`)
      await openPreview(preview.batch.id)
      await loadMeta()
    } catch (err: any) {
      setError(err.message || 'Import confirmation failed.')
    } finally {
      setActionBusy(false)
    }
  }

  const handleCancel = async () => {
    if (!preview) return
    setError('')
    setActionBusy(true)
    try {
      await apiRequest(`/api/v1/imports/${preview.batch.id}/cancel`, { method: 'POST' })
      setCancelOpen(false)
      setMessage('Batch cancelled. No rates were inserted.')
      setPreview(null)
      await loadMeta()
    } catch (err: any) {
      setError(err.message || 'Failed to cancel import batch.')
    } finally {
      setActionBusy(false)
    }
  }

  const handleDownloadTemplate = async () => {
    setError('')
    try {
      await downloadFile('/api/v1/imports/template', 'NLG_Standard_Rate_Import_Template.xlsx')
    } catch (err: any) {
      setError(err.message || 'Failed to download template.')
    }
  }

  const handleDownloadErrors = async (batchId: string) => {
    setError('')
    try {
      await downloadFile(`/api/v1/imports/${batchId}/errors.xlsx`, `NLG_Import_Validation_${batchId.slice(0, 8)}.xlsx`)
    } catch (err: any) {
      setError(err.message || 'Failed to download error report.')
    }
  }

  const filteredRows = useMemo(() => {
    const rows: any[] = preview?.rows || []
    if (rowFilter === 'ALL') return rows
    if (rowFilter === 'VALID') return rows.filter((r) => r.validation_status === 'VALID' || r.validation_status === 'IMPORTED')
    if (rowFilter === 'WARNING_DUPLICATE') return rows.filter((r) => r.validation_status === 'WARNING_DUPLICATE')
    return rows.filter((r) => !['VALID', 'IMPORTED', 'WARNING_DUPLICATE'].includes(r.validation_status))
  }, [preview, rowFilter])

  const batchSlice = batches.slice((batchPage - 1) * batchPageSize, batchPage * batchPageSize)

  const currentStep = !preview ? 1 : preview.batch.status === 'VALIDATED' ? 2 : 3

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Excel Import"
        description="Upload NLG Standard Template or carrier-specific flat / equipment-matrix sheets (.xlsx, .xlsm, max 20 MB)."
        actions={
          <button type="button" onClick={handleDownloadTemplate} className="btn-secondary">
            <Download className="h-4 w-4 shrink-0 text-status-okSolid" aria-hidden="true" />
            Download Template
          </button>
        }
      />

      {/* Workflow stage indicator */}
      <ol className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600" aria-label="Import workflow steps">
        {[
          { step: 1, label: '1. Upload & Profile' },
          { step: 2, label: '2. Validate & Resolve' },
          { step: 3, label: '3. Confirm & Record' },
        ].map((s) => (
          <li
            key={s.step}
            className={`rounded-md border px-3 py-1.5 ${
              currentStep === s.step
                ? 'border-brand-navy bg-brand-navy text-white'
                : currentStep > s.step
                ? 'border-status-okBorder bg-status-okBg text-status-okText'
                : 'border-surface-line bg-white text-slate-600'
            }`}
          >
            {s.label}
          </li>
        ))}
      </ol>

      {metaError && <ErrorState message={metaError} onRetry={loadMeta} />}
      {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}
      {message && <Alert tone="ok" onDismiss={() => setMessage('')}>{message}</Alert>}

      <form onSubmit={handleUpload} className="card space-y-4 p-4">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragActive(false)
            acceptFile(e.dataTransfer.files?.[0] || null)
          }}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed px-4 py-3.5 transition-colors ${
            dragActive ? 'border-brand-navy bg-status-infoBg' : 'border-slate-300 bg-surface'
          }`}
        >
          <div className="min-w-0">
            <label htmlFor={`${uid}-file`} className="block text-xs font-semibold text-brand-navy">
              Select or drop Excel workbook (.xlsx, .xlsm, up to 20 MB) *
            </label>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              {file ? (
                <MiddleTruncate text={`${file.name} (${(file.size / 1024).toFixed(1)} KB)`} tailKeep={20} className="font-code text-slate-900" />
              ) : (
                'No file selected.'
              )}
            </p>
          </div>
          <input
            id={`${uid}-file`}
            type="file"
            accept=".xlsx,.xlsm"
            required
            onChange={(e) => acceptFile(e.target.files?.[0] || null)}
            className="input-field w-full sm:w-64"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto]">
          <div>
            <label htmlFor={`${uid}-profile`} className="mb-1 block text-xs font-medium text-slate-700">
              Mapping Profile (Optional)
            </label>
            <select id={`${uid}-profile`} className="input-field" value={selectedProfileId} onChange={(e) => setSelectedProfileId(e.target.value)}>
              <option value="">Auto-detect profile</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (v{p.profile_version}, {p.layout_mode})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${uid}-carrier`} className="mb-1 block text-xs font-medium text-slate-700">
              Force Carrier (Optional)
            </label>
            <select id={`${uid}-carrier`} className="input-field" value={selectedCarrierId} onChange={(e) => setSelectedCarrierId(e.target.value)}>
              <option value="">Read from sheet</option>
              {carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={uploading || !file} className="btn-primary w-full md:w-auto">
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              {uploading ? 'Validating...' : 'Upload & Preview'}
            </button>
          </div>
        </div>
      </form>

      {previewLoading && <LoadingState label="Loading import preview..." rows={5} />}

      {!previewLoading && preview && (
        <div className="card space-y-4 overflow-hidden p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-line pb-3">
            <div className="min-w-0 max-w-full">
              <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-brand-navy">
                <span className="shrink-0">Preview:</span>
                <MiddleTruncate text={preview.batch.original_filename} tailKeep={16} className="font-code" />
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-600 tabular-nums">
                <span>Total: <strong className="font-code text-slate-900">{preview.batch.total_rows}</strong></span>
                <span className="text-status-okText">Valid: <strong className="font-code">{preview.batch.valid_rows}</strong></span>
                <span className="text-status-warnText">Duplicates: <strong className="font-code">{preview.batch.duplicate_rows}</strong></span>
                <span className="text-status-errText">Errors: <strong className="font-code">{preview.batch.failed_rows}</strong></span>
                <StatusBadge status={preview.batch.status} />
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDownloadErrors(preview.batch.id)}
                className="btn-secondary"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" /> Error Report
              </button>
              {preview.batch.status === 'VALIDATED' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowMapping((m) => !m)}
                    aria-expanded={showMapping}
                    className="btn-secondary"
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {showMapping ? 'Hide Mapping' : 'Edit Mapping'}
                  </button>
                  <button type="button" onClick={() => setCancelOpen(true)} className="btn-secondary">
                    Cancel Batch
                  </button>
                  <button type="button" onClick={() => setConfirmOpen(true)} className="btn-accent">
                    Confirm Import
                  </button>
                </>
              )}
            </div>
          </div>

          {preview.batch.status === 'VALIDATED' && (
            <div className="flex flex-wrap items-center gap-4 rounded-md bg-surface px-3.5 py-2.5 text-xs font-medium text-slate-700">
              <label htmlFor={`${uid}-commit`} className="flex flex-wrap items-center gap-2">
                <span>Commit Mode:</span>
                <select id={`${uid}-commit`} className="input-field h-8 w-52 py-0 text-xs" value={commitMode} onChange={(e) => setCommitMode(e.target.value)}>
                  <option value="PARTIAL_VALID_ONLY">Import Valid Rows Only</option>
                  <option value="ALL_OR_NOTHING">Reject File If Any Error</option>
                </select>
              </label>
              <label htmlFor={`${uid}-dupes`} className="flex items-center gap-1.5">
                <input id={`${uid}-dupes`} type="checkbox" checked={includeDupes} onChange={(e) => setIncludeDupes(e.target.checked)} />
                Import duplicate-flagged rows
              </label>
            </div>
          )}

          {preview.batch.status === 'VALIDATED' && showMapping && (
            <div className="space-y-3 rounded-md border border-surface-line bg-surface p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-brand-navy">
                Column Mapping & Reusable Carrier Profile
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label htmlFor={`${uid}-hdr`} className="mb-1 block text-xs font-medium text-slate-700">Header Row #</label>
                  <input id={`${uid}-hdr`} type="number" min={1} className="input-field h-8 py-0 text-xs tabular-nums" value={headerRow} onChange={(e) => setHeaderRow(parseInt(e.target.value || '1', 10))} />
                </div>
                <div>
                  <label htmlFor={`${uid}-layout`} className="mb-1 block text-xs font-medium text-slate-700">Layout Mode</label>
                  <select id={`${uid}-layout`} className="input-field h-8 py-0 text-xs" value={layoutMode} onChange={(e) => setLayoutMode(e.target.value)}>
                    <option value="FLAT_ROW">Flat Row (1 row = 1 rate)</option>
                    <option value="EQUIPMENT_MATRIX">Equipment Matrix (cols = 20'/40'/40'HC)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`${uid}-pname`} className="mb-1 block text-xs font-medium text-slate-700">Save As Reusable Profile Name</label>
                  <input id={`${uid}-pname`} type="text" placeholder="e.g., Maersk Asia Sheet" className="input-field h-8 py-0 text-xs" value={saveProfileName} onChange={(e) => setSaveProfileName(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
                {MAP_TARGETS.map((t) => (
                  <div key={t.key}>
                    <label htmlFor={`${uid}-map-${t.key}`} className="mb-0.5 block text-xs font-medium text-slate-600">{t.label}</label>
                    <select
                      id={`${uid}-map-${t.key}`}
                      className="input-field h-8 py-0 text-xs"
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
              <button type="button" disabled={remapping} onClick={handleRemap} className="btn-primary btn-sm">
                {remapping ? 'Applying...' : 'Re-Apply Mapping'}
              </button>
            </div>
          )}

          {/* Row filter chips */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter preview rows by status">
            {([
              { id: 'ALL', label: `All (${preview.rows.length})` },
              { id: 'VALID', label: `Valid (${preview.batch.valid_rows})` },
              { id: 'WARNING_DUPLICATE', label: `Duplicates (${preview.batch.duplicate_rows})` },
              { id: 'ERROR', label: `Errors (${preview.batch.failed_rows})` },
            ] as Array<{ id: RowFilter; label: string }>).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setRowFilter(chip.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  rowFilter === chip.id
                    ? 'border-brand-navy bg-brand-navy text-white'
                    : 'border-surface-line bg-white text-slate-700 hover:bg-surface'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="table-scroll -mx-4 border-t border-surface-line px-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line bg-surface text-slate-700">
                <tr>
                  <th scope="col" className="px-2 py-2 font-semibold">Row</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Status</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Carrier</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Route</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Equip</th>
                  <th scope="col" className="px-2 py-2 font-semibold">CCY</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Validity</th>
                  <th scope="col" className="px-2 py-2 font-semibold">Validation Messages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-2 py-6 text-center font-medium text-slate-600">
                      No rows match the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r: any) => (
                    <tr key={r.id} className="transition-colors hover:bg-surface">
                      <td className="font-code px-2 py-1.5 text-slate-600">{r.source_row_no}</td>
                      <td className="px-2 py-1.5">
                        <StatusBadge status={r.validation_status} />
                      </td>
                      <td className="px-2 py-1.5 text-slate-800">{r.normalized_payload?.carrier_name || '—'}</td>
                      <td className="px-2 py-1.5 text-slate-700">
                        {r.normalized_payload?.pol_name || '?'} → {r.normalized_payload?.pod_name || '?'}
                      </td>
                      <td className="px-2 py-1.5 font-medium text-slate-700">{r.normalized_payload?.equipment_name || '—'}</td>
                      <td className="font-code px-2 py-1.5 text-slate-700">{r.normalized_payload?.primary_currency_code || '—'}</td>
                      <td className="font-code whitespace-nowrap px-2 py-1.5 text-slate-700">
                        {r.normalized_payload?.effective_date || '?'} → {r.normalized_payload?.expiry_date || '?'}
                      </td>
                      <td className="break-words px-2 py-1.5 font-medium text-status-errText">
                        {(r.errors || []).map((e: any, i: number) => <div key={i}>{e.message}</div>)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {loadingMeta && batches.length === 0 ? (
        <LoadingState label="Loading import history..." rows={3} />
      ) : (
        <div className="card min-w-0 overflow-hidden">
          <div className="border-b border-surface-line px-4 py-3">
            <h2 className="text-sm font-semibold text-brand-navy">Import Batch History</h2>
          </div>
          {batches.length === 0 ? (
            <EmptyState title="No imports recorded yet" description="Uploaded Excel rate batches will appear here." />
          ) : (
            <>
              <div className="table-scroll">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line bg-surface text-slate-700">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">File</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Uploaded By</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">Total</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">OK</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">Failed</th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-muted">
                    {batchSlice.map((b) => (
                      <tr key={b.id} className="transition-colors hover:bg-surface">
                        <td className="max-w-[260px] px-3 py-2 font-medium text-slate-900">
                          <MiddleTruncate text={b.original_filename} tailKeep={14} />
                        </td>
                        <td className="px-3 py-2 text-slate-700">{b.uploaded_by}</td>
                        <td className="px-3 py-2"><StatusBadge status={b.status} /></td>
                        <td className="font-code px-3 py-2 text-right text-slate-700">{b.total_rows}</td>
                        <td className="font-code px-3 py-2 text-right font-semibold text-status-okText">{b.success_rows}</td>
                        <td className="font-code px-3 py-2 text-right font-semibold text-status-errText">{b.failed_rows}</td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => openPreview(b.id)} className="link-action">
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={batchPage}
                pageSize={batchPageSize}
                total={batches.length}
                onPageChange={setBatchPage}
                onPageSizeChange={setBatchPageSize}
                pageSizeOptions={[15, 25, 50]}
              />
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Freight Rate Import"
        description={`Commit mode: ${commitMode === 'ALL_OR_NOTHING' ? 'Reject file if any error' : 'Import valid rows only'}. Duplicate rows included: ${includeDupes ? 'Yes' : 'No'}.`}
        confirmLabel="Commit Import"
        loading={actionBusy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      >
        <p className="text-xs font-medium text-slate-600">
          Valid rows will be recorded as permanent freight-rate entries linked to this import batch. Historical rates are never overwritten.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel Import Batch"
        description="This marks the validated batch as CANCELLED without importing any rows."
        confirmLabel="Cancel Batch"
        cancelLabel="Keep Preview"
        tone="danger"
        loading={actionBusy}
        onConfirm={handleCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  )
}
