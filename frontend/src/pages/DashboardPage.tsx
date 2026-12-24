import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Database, Ship, TrendingUp, Upload } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getExpiryInfo } from '../lib/format'
import { MiddleTruncate } from '../components/MiddleTruncate'

export function DashboardPage() {
  const { hasPerm } = useAuth()
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    apiRequest('/api/v1/dashboard/summary')
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="alert-err">{error}</div>
  if (!data) return <div className="p-4 text-sm font-medium text-slate-600">Loading dashboard metrics...</div>

  const fx = data.fx_status

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-brand-navy">Dashboard</h1>
          <p className="text-xs font-medium text-slate-600">
            Live database snapshot for business date <span className="font-code">{data.business_date}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/enquiry" className="btn-primary">New Route Enquiry</Link>
          {hasPerm('rate:create') && <Link to="/rates/new" className="btn-accent">Enter Rate</Link>}
        </div>
      </div>

      {fx?.is_stale && (
        <div className="alert-warn flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-status-warnSolid" />
          <span className="min-w-0 break-words">
            Exchange rate snapshots are stale or not yet synced ({fx.snapshot_count} stored snapshots).
            {fx.last_sync?.error_message ? ` Last error: ${fx.last_sync.error_message}` : ''}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Active Carriers</span>
            <Ship className="h-4 w-4 shrink-0 text-brand-navy" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_carriers}</div>
          {data.unverified_carriers > 0 && (
            <div className="mt-1 text-xs font-medium text-status-warnText">
              {data.unverified_carriers} pending reconciliation
            </div>
          )}
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Centralized Ports</span>
            <Database className="h-4 w-4 shrink-0 text-brand-navy" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_ports}</div>
          {data.unverified_ports > 0 && (
            <div className="mt-1 text-xs font-medium text-status-warnText">
              {data.unverified_ports} pending reconciliation
            </div>
          )}
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Current Active Rates</span>
            <TrendingUp className="h-4 w-4 shrink-0 text-status-okSolid" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.current_active_rates}</div>
          <div className="mt-1 text-xs font-medium text-slate-600">{data.available_routes} active POL-POD routes</div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>FX Feed Status</span>
            {fx?.is_stale ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-status-warnSolid" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-status-okSolid" />
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className={fx?.is_stale ? 'badge-warn' : 'badge-ok'}>
              {fx?.is_stale ? 'Stale: refresh needed' : 'Current'}
            </span>
          </div>
          <div className="mt-2 text-xs font-medium text-slate-600">
            {fx?.provider} | Latest: <span className="font-code">{fx?.latest_rate_date || 'Never synced'}</span>
          </div>
        </div>
      </div>

      {hasPerm('dashboard:view_pricing_ops') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card min-w-0 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-brand-navy">
                Upcoming Expiries (next {data.expiring_soon_days} days)
              </h2>
              <div className="flex flex-wrap gap-2">
                <span className="badge-warn tabular-nums">{data.upcoming_expiries_count} expiring soon</span>
                <span className="badge-err tabular-nums">{data.expired_rates_count} expired</span>
              </div>
            </div>
            {(!data.upcoming_expiries || data.upcoming_expiries.length === 0) ? (
              <p className="text-xs font-medium text-slate-500">No rates expiring in this window.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line text-slate-600">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Carrier</th>
                      <th className="py-2 pr-2 font-semibold">Route</th>
                      <th className="py-2 pr-2 font-semibold">Equip</th>
                      <th className="py-2 font-semibold">Urgency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-muted">
                    {data.upcoming_expiries.map((row: any) => {
                      const info = getExpiryInfo(row.expiry_date, data.business_date, data.expiring_soon_days || 7)
                      const badgeCls = info.tone === 'err' ? 'badge-err' : info.tone === 'warn' ? 'badge-warn' : 'badge-ok'
                      return (
                        <tr key={row.version_id}>
                          <td className="py-2 pr-2 font-medium text-brand-navy">{row.carrier}</td>
                          <td className="py-2 pr-2 text-slate-700">{row.route}</td>
                          <td className="py-2 pr-2 font-code text-slate-700">{row.equipment}</td>
                          <td className="py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={badgeCls}>{info.label}</span>
                              <span className="font-code text-slate-500">{row.expiry_date}</span>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card min-w-0 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-brand-navy">
                <Upload className="h-4 w-4 shrink-0" /> Recent Excel Imports
              </h2>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {data.import_failures_count} failed/partial
              </span>
            </div>
            {(!data.recent_imports || data.recent_imports.length === 0) ? (
              <p className="text-xs font-medium text-slate-500">No bulk imports recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line text-slate-600">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">File</th>
                      <th className="py-2 pr-2 font-semibold">Status</th>
                      <th className="py-2 text-right font-semibold">OK / Err</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-muted">
                    {data.recent_imports.map((b: any) => (
                      <tr key={b.id}>
                        <td className="max-w-[210px] py-2 pr-2 font-medium text-slate-800">
                          <MiddleTruncate text={b.filename} />
                        </td>
                        <td className="py-2 pr-2">
                          <span className="badge-muted font-code">{b.status}</span>
                        </td>
                        <td className="py-2 text-right font-code text-slate-700">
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
        <div className="card min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Recent Audited Activity</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line text-slate-600">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Timestamp (UTC)</th>
                  <th className="py-2 pr-3 font-semibold">Actor</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 font-semibold">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {data.recent_activity.map((a: any) => (
                  <tr key={a.id}>
                    <td className="font-code whitespace-nowrap py-2 pr-3 text-slate-500">
                      {a.occurred_at?.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2 pr-3 font-medium text-slate-800">{a.actor}</td>
                    <td className="py-2 pr-3">
                      <span className="badge-muted font-code">{a.action}</span>
                    </td>
                    <td className="font-code py-2 text-slate-600">{a.entity_type}</td>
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
