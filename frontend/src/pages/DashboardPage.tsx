import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Database, Ship, TrendingUp, Upload } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'

export function DashboardPage() {
  const { hasPerm } = useAuth()
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    apiRequest('/api/v1/dashboard/summary')
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="card p-4 text-sm text-red-700">{error}</div>
  if (!data) return <div className="p-4 text-sm text-slate-500">Loading dashboard metrics...</div>

  const fx = data.fx_status

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Dashboard</h1>
          <p className="text-xs text-slate-500">Live database snapshot for business date {data.business_date}</p>
        </div>
        <div className="flex gap-2">
          <Link to="/enquiry" className="btn-primary">New Route Enquiry</Link>
          {hasPerm('rate:create') && <Link to="/rates/new" className="btn-accent">Enter Rate</Link>}
        </div>
      </div>

      {fx?.is_stale && (
        <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Exchange rate snapshots are stale or not yet synced ({fx.snapshot_count} stored snapshots).
            {fx.last_sync?.error_message ? ` Last error: ${fx.last_sync.error_message}` : ''}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Carriers</span>
            <Ship className="h-4 w-4 text-brand-navy" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_carriers}</div>
          {data.unverified_carriers > 0 && (
            <div className="mt-1 text-[11px] text-amber-700">{data.unverified_carriers} pending reconciliation</div>
          )}
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Centralized Ports</span>
            <Database className="h-4 w-4 text-brand-navy" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_ports}</div>
          {data.unverified_ports > 0 && (
            <div className="mt-1 text-[11px] text-amber-700">{data.unverified_ports} pending reconciliation</div>
          )}
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Current Active Rates</span>
            <TrendingUp className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.current_active_rates}</div>
          <div className="mt-1 text-[11px] text-slate-500">{data.available_routes} active POL-POD routes</div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>FX Feed Status</span>
            {fx?.is_stale ? (
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            )}
          </div>
          <div className="mt-2 text-lg font-bold text-brand-navy">
            {fx?.is_stale ? 'STALE' : 'CURRENT'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {fx?.provider} | Latest: {fx?.latest_rate_date || 'Never synced'}
          </div>
        </div>
      </div>

      {hasPerm('dashboard:view_pricing_ops') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-brand-navy">
                Upcoming Expiries (next {data.expiring_soon_days} days)
              </h2>
              <div className="flex gap-2 text-xs">
                <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-800 tabular-nums">
                  {data.upcoming_expiries_count} expiring
                </span>
                <span className="rounded bg-red-100 px-2 py-0.5 font-medium text-red-800 tabular-nums">
                  {data.expired_rates_count} expired
                </span>
              </div>
            </div>
            {(!data.upcoming_expiries || data.upcoming_expiries.length === 0) ? (
              <p className="text-xs text-slate-500">No rates expiring in this window.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-2">Carrier</th>
                      <th className="py-1.5 pr-2">Route</th>
                      <th className="py-1.5 pr-2">Equip</th>
                      <th className="py-1.5">Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.upcoming_expiries.map((row: any) => (
                      <tr key={row.version_id}>
                        <td className="py-1.5 pr-2 font-medium">{row.carrier}</td>
                        <td className="py-1.5 pr-2">{row.route}</td>
                        <td className="py-1.5 pr-2">{row.equipment}</td>
                        <td className="py-1.5 font-medium text-amber-800 tabular-nums">{row.expiry_date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-brand-navy">
                <Upload className="h-4 w-4" /> Recent Excel Imports
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {data.import_failures_count} failed/partial
              </span>
            </div>
            {(!data.recent_imports || data.recent_imports.length === 0) ? (
              <p className="text-xs text-slate-500">No bulk imports recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-2">File</th>
                      <th className="py-1.5 pr-2">Status</th>
                      <th className="py-1.5 text-right">OK / Err</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recent_imports.map((b: any) => (
                      <tr key={b.id}>
                        <td className="py-1.5 pr-2 truncate max-w-[180px]">{b.filename}</td>
                        <td className="py-1.5 pr-2">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium">{b.status}</span>
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {b.success_rows} / {b.failed_rows}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {hasPerm('dashboard:view_admin_ops') && data.recent_activity && (
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Recent Audited Activity</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3">Timestamp (UTC)</th>
                  <th className="py-1.5 pr-3">Actor</th>
                  <th className="py-1.5 pr-3">Action</th>
                  <th className="py-1.5">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_activity.map((a: any) => (
                  <tr key={a.id}>
                    <td className="py-1.5 pr-3 tabular-nums text-slate-500">{a.occurred_at?.replace('T', ' ').slice(0, 19)}</td>
                    <td className="py-1.5 pr-3 font-medium">{a.actor}</td>
                    <td className="py-1.5 pr-3"><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">{a.action}</span></td>
                    <td className="py-1.5 text-slate-600">{a.entity_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
