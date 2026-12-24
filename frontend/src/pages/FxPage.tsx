import React, { useCallback, useEffect, useId, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getTodayIsoLocal } from '../lib/format'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Pagination } from '../components/ui/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/Toast'

export function FxPage() {
  const { hasPerm } = useAuth()
  const { notify } = useToast()
  const uid = useId()

  const [latest, setLatest] = useState<any>(null)
  const [snapshots, setSnapshots] = useState<any[]>([])
  const [overrides, setOverrides] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const [snapPage, setSnapPage] = useState(1)
  const [snapPageSize, setSnapPageSize] = useState(15)

  const [ovForm, setOvForm] = useState({
    base_currency_code: 'USD',
    target_currency_code: 'AED',
    effective_date: getTodayIsoLocal(),
    override_rate: '',
    reason: '',
  })
  const [confirmOvOpen, setConfirmOvOpen] = useState(false)
  const [applyingOv, setApplyingOv] = useState(false)

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const [l, s, o] = await Promise.all([
        apiRequest('/api/v1/fx/latest?base=USD'),
        apiRequest('/api/v1/fx/snapshots?limit=100'),
        apiRequest('/api/v1/fx/overrides'),
      ])
      setLatest(l)
      setSnapshots(s.items || [])
      setOverrides(o.items || [])
    } catch (e: any) {
      setLoadError(e.message || 'Unable to load exchange rate data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const triggerSync = async () => {
    setSyncing(true); setError(''); setMsg('')
    try {
      const res = await apiRequest('/api/v1/fx/sync', { method: 'POST' })
      setMsg(`Sync ${res.status}: ${res.rates_inserted} new snapshot(s) stored.${res.error ? ` Error: ${res.error}` : ''}`)
      notify('FX rates synced.')
      await load()
    } catch (e: any) {
      setError(e.message || 'FX sync failed.')
    } finally {
      setSyncing(false)
    }
  }

  const handleOverrideSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (ovForm.base_currency_code === ovForm.target_currency_code) {
      setError('Base and target currencies cannot be identical.')
      return
    }
    const rateNum = parseFloat(ovForm.override_rate)
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setError('Override rate must be a positive number.')
      return
    }
    if (!ovForm.reason.trim()) {
      setError('A mandatory reason is required for manual overrides.')
      return
    }
    setConfirmOvOpen(true)
  }

  const confirmApplyOverride = async () => {
    setError(''); setMsg(''); setApplyingOv(true)
    try {
      await apiRequest('/api/v1/fx/overrides', {
        method: 'POST',
        body: JSON.stringify({
          ...ovForm,
          override_rate: parseFloat(ovForm.override_rate),
          reason: ovForm.reason.trim(),
        }),
      })
      setConfirmOvOpen(false)
      setMsg('Manual override recorded and audited.')
      notify('FX override applied.')
      setOvForm((p) => ({ ...p, override_rate: '', reason: '' }))
      await load()
    } catch (err: any) {
      setConfirmOvOpen(false)
      setError(err.message || 'Failed to apply override.')
    } finally {
      setApplyingOv(false)
    }
  }

  const snapSlice = snapshots.slice((snapPage - 1) * snapPageSize, snapPage * snapPageSize)
  const fxStatus = latest?.status

  return (
    <div className="space-y-6">
      <PageHeader
        title="Multi-Currency & Exchange Rates"
        description="Reference snapshots from Frankfurter v2 with historical preservation and audited manual overrides."
        actions={
          hasPerm('fx:sync_trigger') && (
            <button type="button" onClick={triggerSync} disabled={syncing} className="btn-primary">
              <RefreshCw className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin will-change-transform' : ''}`} aria-hidden="true" />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          )
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={load} />}
      {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}
      {msg && <Alert tone="ok" onDismiss={() => setMsg('')}>{msg}</Alert>}

      {fxStatus?.is_stale && (
        <Alert tone="warn">
          Exchange-rate snapshots are stale or not yet synced ({fxStatus.snapshot_count} stored snapshots).
          {fxStatus.last_sync?.error_message ? ` Last error: ${fxStatus.last_sync.error_message}` : ''}
        </Alert>
      )}

      {loading ? (
        <LoadingState label="Loading exchange rates..." rows={5} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(latest?.pairs || []).map((p: any) => (
              <div key={p.target} className="card p-4">
                <div className="font-code text-xs font-semibold text-slate-600">1 {p.base} → {p.target}</div>
                <div className="font-code mt-1 text-2xl font-bold text-brand-navy">{p.rate}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-600">
                  <span>Date: <span className="font-code">{p.rate_date}</span></span>
                  <span>· {p.source}</span>
                  {p.is_override && <span className="badge-warn">Override</span>}
                  {p.is_stale && <span className="badge-warn">Stale</span>}
                </div>
              </div>
            ))}
            {(!latest?.pairs || latest.pairs.length === 0) && (
              <div className="card md:col-span-3">
                <EmptyState
                  title="No FX snapshots stored yet"
                  description="Trigger a sync with Frankfurter v2 to populate USD reference exchange rates."
                />
              </div>
            )}
          </div>

          {hasPerm('fx:override') && (
            <form onSubmit={handleOverrideSubmit} className="card space-y-3 p-4">
              <h2 className="text-sm font-semibold text-brand-navy">Manual Exchange Rate Override (Audited)</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor={`${uid}-base`} className="mb-1 block text-xs font-medium text-slate-700">Base</label>
                  <select id={`${uid}-base`} className="input-field font-code" value={ovForm.base_currency_code} onChange={(e) => setOvForm({ ...ovForm, base_currency_code: e.target.value })}>
                    {['USD', 'AED', 'EUR', 'INR'].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${uid}-target`} className="mb-1 block text-xs font-medium text-slate-700">Target</label>
                  <select id={`${uid}-target`} className="input-field font-code" value={ovForm.target_currency_code} onChange={(e) => setOvForm({ ...ovForm, target_currency_code: e.target.value })}>
                    {['USD', 'AED', 'EUR', 'INR'].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${uid}-date`} className="mb-1 block text-xs font-medium text-slate-700">Effective Date</label>
                  <input id={`${uid}-date`} type="date" className="input-field font-code" value={ovForm.effective_date} onChange={(e) => setOvForm({ ...ovForm, effective_date: e.target.value })} />
                </div>
                <div>
                  <label htmlFor={`${uid}-rate`} className="mb-1 block text-xs font-medium text-slate-700">Override Rate *</label>
                  <input id={`${uid}-rate`} required type="number" step="0.000001" min="0.000001" placeholder="3.6725" className="input-field font-code" value={ovForm.override_rate} onChange={(e) => setOvForm({ ...ovForm, override_rate: e.target.value })} />
                </div>
                <div>
                  <label htmlFor={`${uid}-reason`} className="mb-1 block text-xs font-medium text-slate-700">Reason *</label>
                  <input id={`${uid}-reason`} required placeholder="Mandatory reason" className="input-field" value={ovForm.reason} onChange={(e) => setOvForm({ ...ovForm, reason: e.target.value })} />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-accent">Apply Override</button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card min-w-0 overflow-hidden">
              <div className="border-b border-surface-line px-4 py-3">
                <h2 className="text-sm font-semibold text-brand-navy">Stored Snapshots ({snapshots.length})</h2>
              </div>
              {snapshots.length === 0 ? (
                <EmptyState title="No snapshots stored" />
              ) : (
                <>
                  <div className="table-scroll">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-surface-line bg-surface text-slate-700">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">Pair</th>
                          <th scope="col" className="px-3 py-2 text-right font-semibold">Rate</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Provider</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-muted">
                        {snapSlice.map((s) => (
                          <tr key={s.id} className="transition-colors hover:bg-surface">
                            <td className="font-code px-3 py-2 font-semibold text-slate-800">{s.base}/{s.target}</td>
                            <td className="font-code px-3 py-2 text-right text-slate-900">{s.rate}</td>
                            <td className="font-code px-3 py-2 text-slate-600">{s.rate_date}</td>
                            <td className="px-3 py-2 text-slate-600">{s.provider}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={snapPage}
                    pageSize={snapPageSize}
                    total={snapshots.length}
                    onPageChange={setSnapPage}
                    onPageSizeChange={setSnapPageSize}
                    pageSizeOptions={[15, 25, 50]}
                  />
                </>
              )}
            </div>

            <div className="card min-w-0 overflow-hidden">
              <div className="border-b border-surface-line px-4 py-3">
                <h2 className="text-sm font-semibold text-brand-navy">Manual Overrides History ({overrides.length})</h2>
              </div>
              {overrides.length === 0 ? (
                <EmptyState title="No overrides applied" description="API reference rates are currently used for all conversions." />
              ) : (
                <div className="table-scroll">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-surface-line bg-surface text-slate-700">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Pair</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Rate</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Reason</th>
                        <th scope="col" className="px-3 py-2 font-semibold">By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-muted">
                      {overrides.map((o) => (
                        <tr key={o.id} className="transition-colors hover:bg-surface">
                          <td className="font-code px-3 py-2 font-semibold text-slate-800">{o.base}/{o.target}</td>
                          <td className="font-code px-3 py-2 text-right text-slate-900">{o.override_rate}</td>
                          <td className="break-words px-3 py-2 text-slate-700">{o.reason}</td>
                          <td className="px-3 py-2 text-slate-600">{o.created_by}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmOvOpen}
        title="Confirm Manual FX Override"
        description={`Apply manual rate 1 ${ovForm.base_currency_code} = ${ovForm.override_rate} ${ovForm.target_currency_code} effective ${ovForm.effective_date}?`}
        confirmLabel="Apply Override"
        loading={applyingOv}
        onConfirm={confirmApplyOverride}
        onCancel={() => setConfirmOvOpen(false)}
      >
        <p className="text-xs font-medium text-slate-600">
          Reason logged to audit trail: <strong className="text-slate-900">{ovForm.reason}</strong>
        </p>
      </ConfirmDialog>
    </div>
  )
}
