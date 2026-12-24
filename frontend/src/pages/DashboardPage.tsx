import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Database, RefreshCw, Ship, TrendingUp, Upload } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getExpiryInfo } from '../lib/format'
import { MiddleTruncate } from '../components/MiddleTruncate'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { StatusBadge } from '../components/ui/StatusBadge'

export function DashboardPage() {
  const { hasPerm } = useAuth()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string>('')
  const [error, setError] = useState('')

  const load = useCallback(async (isRefresh = false) => {
    setError('')
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const res = await apiRequest('/api/v1/dashboard/summary')
      setData(res)
      const now = new Date()
      setLastUpdated(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    } catch (e: any) {
      setError(e.message || 'Unable to load dashboard metrics.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load(false)
  }, [load])

  const fx = data?.fx_status

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          data ? (
            <>
              Business date <span className="font-code">{data.business_date}</span>
              {lastUpdated && (
                <>
                  {' '}· Updated <span className="font-code">{lastUpdated}</span>
                </>
              )}
            </>
          ) : (
            'Live freight pricing operations overview'
          )
        }
        actions={
          <>
            <button type="button" onClick={() => load(true)} disabled={refreshing || loading} className="btn-secondary">
              <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? 'animate-spin will-change-transform' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <Link to="/enquiry" className="btn-primary">New Route Enquiry</Link>
            {hasPerm('rate:create') && <Link to="/rates/new" className="btn-accent">Enter Rate</Link>}
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => load(false)} />}
      {loading && !data && <LoadingState label="Loading dashboard metrics..." rows={5} />}

      {data && (
        <>
          {fx?.is_stale && (
            <Alert tone="warn">
              Exchange rate snapshots are stale or not yet synced ({fx.snapshot_count} stored snapshots).
              {fx.last_sync?.error_message ? ` Last error: ${fx.last_sync.error_message}` : ''}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              to="/masters?tab=carriers"
              className="card block p-4 transition-colors hover:border-brand-navy/40 hover:bg-surface"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Active Carriers</span>
                <Ship className="h-4 w-4 shrink-0 text-brand-navy" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_carriers}</div>
              {data.unverified_carriers > 0 ? (
                <div className="mt-1 text-xs font-medium text-status-warnText">
                  {data.unverified_carriers} pending reconciliation
                </div>
              ) : (
                <div className="mt-1 text-xs font-medium text-slate-600">View carrier master</div>
              )}
            </Link>

            <Link
              to="/masters?tab=ports"
              className="card block p-4 transition-colors hover:border-brand-navy/40 hover:bg-surface"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Centralized Ports</span>
                <Database className="h-4 w-4 shrink-0 text-brand-navy" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.total_ports}</div>
              {data.unverified_ports > 0 ? (
                <div className="mt-1 text-xs font-medium text-status-warnText">
                  {data.unverified_ports} pending reconciliation
                </div>
              ) : (
                <div className="mt-1 text-xs font-medium text-slate-600">View port master</div>
              )}
            </Link>

            <Link
              to="/history"
              className="card block p-4 transition-colors hover:border-brand-navy/40 hover:bg-surface"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Current Active Rates</span>
                <TrendingUp className="h-4 w-4 shrink-0 text-status-okSolid" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">{data.current_active_rates}</div>
              <div className="mt-1 text-xs font-medium text-slate-600">
                {data.available_routes} active POL-POD routes
              </div>
            </Link>

            <Link
              to="/fx"
              className="card block p-4 transition-colors hover:border-brand-navy/40 hover:bg-surface"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>FX Feed Status</span>
                {fx?.is_stale ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-status-warnSolid" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-status-okSolid" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2">
                <span className={fx?.is_stale ? 'badge-warn' : 'badge-ok'}>
                  {fx?.is_stale ? 'Stale: refresh needed' : 'Current'}
                </span>
              </div>
              <div className="mt-2 text-xs font-medium text-slate-600">
                {fx?.provider} · Latest <span className="font-code">{fx?.latest_rate_date || 'Never synced'}</span>
              </div>
            </Link>
          </div>

          {hasPerm('dashboard:view_pricing_ops') && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="card min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-3">
                  <h2 className="text-sm font-semibold text-brand-navy">
                    Upcoming Expiries (next {data.expiring_soon_days} days)
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <span className="badge-warn tabular-nums">{data.upcoming_expiries_count} expiring soon</span>
                    <span className="badge-err tabular-nums">{data.expired_rates_count} expired</span>
                  </div>
                </div>
                {(!data.upcoming_expiries || data.upcoming_expiries.length === 0) ? (
                  <EmptyState
                    title="No upcoming expiries"
                    description="No active freight rates are expiring inside this window."
                  />
                ) : (
                  <div className="table-scroll">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-surface-line bg-surface text-slate-700">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">Carrier</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Route</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Equip</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Urgency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-muted">
                        {data.upcoming_expiries.map((row: any) => {
                          const info = getExpiryInfo(row.expiry_date, data.business_date, data.expiring_soon_days || 7)
                          const badgeCls = info.tone === 'err' ? 'badge-err' : info.tone === 'warn' ? 'badge-warn' : 'badge-ok'
                          return (
                            <tr key={row.version_id} className="transition-colors hover:bg-surface">
                              <td className="px-3 py-2 font-semibold text-brand-navy">{row.carrier}</td>
                              <td className="px-3 py-2 text-slate-700">{row.route}</td>
                              <td className="font-code px-3 py-2 text-slate-700">{row.equipment}</td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={badgeCls}>{info.label}</span>
                                  <span className="font-code text-slate-600">{row.expiry_date}</span>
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

              <div className="card min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-3">
                  <h2 className="flex items-center gap-1.5 text-sm font-semibold text-brand-navy">
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" /> Recent Excel Imports
                  </h2>
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    {data.import_failures_count} failed / partial
                  </span>
                </div>
                {(!data.recent_imports || data.recent_imports.length === 0) ? (
                  <EmptyState
                    title="No imports recorded yet"
                    description="Upload an Excel rate sheet from Bulk Excel Import to see batch status here."
                  />
                ) : (
                  <div className="table-scroll">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-surface-line bg-surface text-slate-700">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">File</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                          <th scope="col" className="px-3 py-2 text-right font-semibold">OK / Err</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-muted">
                        {data.recent_imports.map((b: any) => (
                          <tr key={b.id} className="transition-colors hover:bg-surface">
                            <td className="max-w-[220px] px-3 py-2 font-medium text-slate-900">
                              <MiddleTruncate text={b.filename} />
                            </td>
                            <td className="px-3 py-2">
                              <StatusBadge status={b.status} />
                            </td>
                            <td className="font-code px-3 py-2 text-right text-slate-700">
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

          {hasPerm('dashboard:view_admin_ops') && (
            <div className="card min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-3">
                <h2 className="text-sm font-semibold text-brand-navy">Recent Audited Activity</h2>
                <Link to="/admin/audit" className="link-action text-xs">Open Full Audit Log</Link>
              </div>
              {(!data.recent_activity || data.recent_activity.length === 0) ? (
                <EmptyState title="No recent activity" description="Audited actions will appear here." />
              ) : (
                <div className="table-scroll">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-surface-line bg-surface text-slate-700">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Timestamp (UTC)</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Actor</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Action</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Entity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-muted">
                      {data.recent_activity.map((a: any) => (
                        <tr key={a.id} className="transition-colors hover:bg-surface">
                          <td className="font-code whitespace-nowrap px-3 py-2 text-slate-600">
                            {a.occurred_at?.replace('T', ' ').slice(0, 19)}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">{a.actor}</td>
                          <td className="px-3 py-2">
                            <span className="badge-muted font-code">{a.action}</span>
                          </td>
                          <td className="font-code px-3 py-2 text-slate-600">{a.entity_type}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
