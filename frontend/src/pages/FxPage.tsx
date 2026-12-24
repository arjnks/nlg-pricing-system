import React, { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getTodayIsoLocal } from '../lib/format'

export function FxPage() {
  const { hasPerm } = useAuth()
  const [latest, setLatest] = useState<any>(null)
  const [snapshots, setSnapshots] = useState<any[]>([])
  const [overrides, setOverrides] = useState<any[]>([])
  const [syncing, setSyncing] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const [ovForm, setOvForm] = useState({
    base_currency_code: 'USD',
    target_currency_code: 'AED',
    effective_date: getTodayIsoLocal(),
    override_rate: '',
    reason: '',
  })

  const load = async () => {
    const [l, s, o] = await Promise.all([
      apiRequest('/api/v1/fx/latest?base=USD'),
      apiRequest('/api/v1/fx/snapshots?limit=40'),
      apiRequest('/api/v1/fx/overrides'),
    ])
    setLatest(l)
    setSnapshots(s.items || [])
    setOverrides(o.items || [])
  }

  useEffect(() => {
    load()
  }, [])

  const triggerSync = async () => {
    setSyncing(true); setError(''); setMsg('')
    try {
      const res = await apiRequest('/api/v1/fx/sync', { method: 'POST' })
      setMsg(`Sync ${res.status}: ${res.rates_inserted} new snapshot(s) stored.${res.error ? ` Error: ${res.error}` : ''}`)
      await load()
    } catch (e: any) { setError(e.message) }
    finally { setSyncing(false) }
  }

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await apiRequest('/api/v1/fx/overrides', {
        method: 'POST',
        body: JSON.stringify({ ...ovForm, override_rate: parseFloat(ovForm.override_rate) }),
      })
      setMsg('Manual override recorded and audited.')
      setOvForm((p) => ({ ...p, override_rate: '', reason: '' }))
      await load()
    } catch (err: any) { setError(err.message) }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-brand-navy">Multi-Currency & Exchange Rates</h1>
          <p className="text-xs font-medium text-slate-600">
            Reference snapshots from Frankfurter v2 with full historical preservation and audited manual overrides.
          </p>
        </div>
        {hasPerm('fx:sync_trigger') && (
          <button type="button" onClick={triggerSync} disabled={syncing} className="btn-primary">
            <RefreshCw className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin will-change-transform' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        )}
      </div>

      {error && <div className="alert-err">{error}</div>}
      {msg && <div className="alert-ok">{msg}</div>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {(latest?.pairs || []).map((p: any) => (
          <div key={p.target} className="card p-4">
            <div className="font-code text-xs font-medium text-slate-600">1 {p.base} → {p.target}</div>
            <div className="font-code mt-1 text-2xl font-bold text-brand-navy">{p.rate}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
              <span>Date: <span className="font-code">{p.rate_date}</span></span>
              <span>| {p.source}</span>
              {p.is_override && <span className="badge-warn">Override</span>}
            </div>
          </div>
        ))}
        {(!latest?.pairs || latest.pairs.length === 0) && (
          <div className="card p-4 text-xs font-medium text-slate-500 md:col-span-3">
            No FX snapshots stored yet. Administrator can trigger sync above.
          </div>
        )}
      </div>

      {hasPerm('fx:override') && (
        <form onSubmit={submitOverride} className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold text-brand-navy">Manual Exchange Rate Override (Audited)</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-5">
            <select className="input-field font-code" value={ovForm.base_currency_code} onChange={(e) => setOvForm({ ...ovForm, base_currency_code: e.target.value })}>
              {['USD', 'AED', 'EUR', 'INR'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="input-field font-code" value={ovForm.target_currency_code} onChange={(e) => setOvForm({ ...ovForm, target_currency_code: e.target.value })}>
              {['USD', 'AED', 'EUR', 'INR'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="date" className="input-field" value={ovForm.effective_date} onChange={(e) => setOvForm({ ...ovForm, effective_date: e.target.value })} />
            <input required type="number" step="0.000001" placeholder="Rate" className="input-field font-code" value={ovForm.override_rate} onChange={(e) => setOvForm({ ...ovForm, override_rate: e.target.value })} />
            <input required placeholder="Mandatory reason" className="input-field" value={ovForm.reason} onChange={(e) => setOvForm({ ...ovForm, reason: e.target.value })} />
          </div>
          <button type="submit" className="btn-accent">Apply Override</button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card min-w-0 overflow-x-auto p-4">
          <h2 className="mb-2 text-sm font-semibold text-brand-navy">Recent Stored Snapshots</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-line text-slate-600">
              <tr>
                <th className="py-2 font-semibold">Pair</th>
                <th className="py-2 text-right font-semibold">Rate</th>
                <th className="py-2 pl-3 font-semibold">Date</th>
                <th className="py-2 font-semibold">Provider</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-muted">
              {snapshots.map((s) => (
                <tr key={s.id}>
                  <td className="font-code py-2 font-medium text-slate-800">{s.base}/{s.target}</td>
                  <td className="font-code py-2 text-right text-slate-900">{s.rate}</td>
                  <td className="font-code py-2 pl-3 text-slate-600">{s.rate_date}</td>
                  <td className="py-2 text-slate-500">{s.provider}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card min-w-0 overflow-x-auto p-4">
          <h2 className="mb-2 text-sm font-semibold text-brand-navy">Manual Overrides History</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-line text-slate-600">
              <tr>
                <th className="py-2 font-semibold">Pair</th>
                <th className="py-2 text-right font-semibold">Rate</th>
                <th className="py-2 pl-3 font-semibold">Reason</th>
                <th className="py-2 font-semibold">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-muted">
              {overrides.length === 0 ? (
                <tr><td colSpan={4} className="py-3 font-medium text-slate-500">No overrides applied.</td></tr>
              ) : overrides.map((o) => (
                <tr key={o.id}>
                  <td className="font-code py-2 font-medium text-slate-800">{o.base}/{o.target}</td>
                  <td className="font-code py-2 text-right text-slate-900">{o.override_rate}</td>
                  <td className="break-words py-2 pl-3 text-slate-700">{o.reason}</td>
                  <td className="py-2 text-slate-500">{o.created_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
