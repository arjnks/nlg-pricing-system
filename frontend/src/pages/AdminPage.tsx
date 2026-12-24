import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Eye, EyeOff, RotateCcw } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'
import { PageHeader } from '../components/ui/PageHeader'
import { Alert } from '../components/ui/Alert'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Modal } from '../components/ui/Modal'
import { Pagination } from '../components/ui/Pagination'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useToast } from '../components/ui/Toast'

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  PRICING: 'Pricing Department',
  GENERAL: 'General (Read-Only)',
}

export function UsersAdminPage() {
  const { notify } = useToast()
  const uid = useId()

  const [users, setUsers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [creating, setCreating] = useState(false)

  const [form, setForm] = useState({
    email: '',
    full_name: '',
    password: '',
    department: 'Pricing',
    role_code: 'PRICING',
    grant_bulk_import: false,
  })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'disable'; user: any }
    | { kind: 'revoke_import'; user: any }
    | null
  >(null)
  const [actionBusy, setActionBusy] = useState(false)

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const res = await apiRequest('/api/v1/admin/users')
      setUsers(res.items || [])
    } catch (err: any) {
      setLoadError(err.message || 'Unable to load employees.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg(''); setCreating(true)
    try {
      await apiRequest('/api/v1/admin/users', { method: 'POST', body: JSON.stringify(form) })
      setForm({ email: '', full_name: '', password: '', department: 'Pricing', role_code: 'PRICING', grant_bulk_import: false })
      setMsg('Employee account created.')
      notify('Employee account created.')
      await load()
    } catch (err: any) {
      setError(err.message || 'Failed to create employee account.')
    } finally {
      setCreating(false)
    }
  }

  const executeToggleImport = async (u: any, nextEffect: 'ALLOW' | 'DENY') => {
    setError(''); setMsg(''); setActionBusy(true)
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({
          permission_code: 'rate:import',
          effect: nextEffect,
          reason: `Admin toggled bulk import permission to ${nextEffect}`,
        }),
      })
      setConfirmAction(null)
      setMsg(`Bulk Excel upload ${nextEffect === 'ALLOW' ? 'granted to' : 'revoked from'} ${u.full_name}.`)
      await load()
    } catch (err: any) {
      setConfirmAction(null)
      setError(err.message || 'Failed to update bulk upload permission.')
    } finally {
      setActionBusy(false)
    }
  }

  const executeToggleActive = async (u: any) => {
    setError(''); setMsg(''); setActionBusy(true)
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      })
      setConfirmAction(null)
      setMsg(`${u.full_name} ${u.is_active ? 'disabled' : 'enabled'}.`)
      await load()
    } catch (err: any) {
      setConfirmAction(null)
      setError(err.message || 'Failed to update account status.')
    } finally {
      setActionBusy(false)
    }
  }

  const q = search.trim().toLowerCase()
  const filteredUsers = useMemo(
    () =>
      q
        ? users.filter(
            (u) =>
              u.full_name.toLowerCase().includes(q) ||
              u.email.toLowerCase().includes(q) ||
              (u.department || '').toLowerCase().includes(q)
          )
        : users,
    [users, q]
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Permissions"
        description="Bulk Excel upload must be explicitly granted per employee; Pricing role alone does not enable it."
      />

      {loadError && <ErrorState message={loadError} onRetry={load} />}
      {error && <Alert tone="err" onDismiss={() => setError('')}>{error}</Alert>}
      {msg && <Alert tone="ok" onDismiss={() => setMsg('')}>{msg}</Alert>}

      <form onSubmit={createUser} className="card space-y-3 p-4">
        <h2 className="text-sm font-semibold text-brand-navy">Add Employee Account</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor={`${uid}-name`} className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
            <input id={`${uid}-name`} required placeholder="Full name" className="input-field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </div>
          <div>
            <label htmlFor={`${uid}-email`} className="mb-1 block text-xs font-medium text-slate-700">Email *</label>
            <input id={`${uid}-email`} required placeholder="name@naverlineglobal.com" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label htmlFor={`${uid}-pw`} className="mb-1 block text-xs font-medium text-slate-700">Password (8+ characters) *</label>
            <div className="relative flex items-center">
              <input
                id={`${uid}-pw`}
                required
                type={showPw ? 'text' : 'password'}
                minLength={8}
                placeholder="Minimum 8 characters"
                className="input-field pr-9"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <button
                type="button"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw((s) => !s)}
                className="absolute right-2 rounded p-1 text-slate-600 hover:bg-surface-muted"
              >
                {showPw ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-56">
              <label htmlFor={`${uid}-role`} className="mb-1 block text-xs font-medium text-slate-700">Role</label>
              <select id={`${uid}-role`} className="input-field" value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value })}>
                <option value="GENERAL">General (Read-Only)</option>
                <option value="PRICING">Pricing Department</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>
            <label htmlFor={`${uid}-imp`} className="flex h-[38px] items-center gap-2 text-xs font-medium text-slate-700">
              <input id={`${uid}-imp`} type="checkbox" checked={form.grant_bulk_import} onChange={(e) => setForm({ ...form, grant_bulk_import: e.target.checked })} />
              Allow Bulk Excel Upload
            </label>
          </div>
          <button type="submit" disabled={creating} className="btn-primary">
            {creating ? 'Creating...' : 'Create User'}
          </button>
        </div>
      </form>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-3">
          <h2 className="text-sm font-semibold text-brand-navy">Employees ({users.length})</h2>
          <div className="w-full sm:w-64">
            <label htmlFor={`${uid}-usearch`} className="sr-only">Search employees</label>
            <input
              id={`${uid}-usearch`}
              type="text"
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field h-8 py-0 text-xs"
            />
          </div>
        </div>
        {loading ? (
          <LoadingState label="Loading employees..." rows={4} />
        ) : filteredUsers.length === 0 ? (
          <EmptyState title="No employees found" description="Try clearing the search query." />
        ) : (
          <div className="table-scroll">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line bg-surface text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Employee</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Email</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Role</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Bulk Upload</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-surface">
                    <td className="px-3 py-2 font-semibold text-brand-navy">{u.full_name}</td>
                    <td className="break-all px-3 py-2 text-slate-700">{u.email}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {u.roles.map((r: string) => ROLE_LABELS[r] || r).join(', ')}
                    </td>
                    <td className="px-3 py-2">
                      <span className={u.has_bulk_import ? 'badge-warn' : 'badge-muted'}>
                        {u.has_bulk_import ? 'Allowed' : 'Restricted'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={u.is_active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-3">
                        {!u.roles.includes('ADMIN') && (
                          <button
                            type="button"
                            onClick={() =>
                              u.has_bulk_import
                                ? setConfirmAction({ kind: 'revoke_import', user: u })
                                : executeToggleImport(u, 'ALLOW')
                            }
                            className="link-accent"
                          >
                            {u.has_bulk_import ? 'Revoke Import' : 'Grant Import'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            u.is_active
                              ? setConfirmAction({ kind: 'disable', user: u })
                              : executeToggleActive(u)
                          }
                          className={u.is_active ? 'link-danger' : 'link-success'}
                        >
                          {u.is_active ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmAction?.kind === 'disable'}
        title="Disable Employee Account"
        description={confirmAction ? `Disable ${confirmAction.user.full_name}? All active sessions for this user will be revoked immediately.` : ''}
        confirmLabel="Disable Account"
        tone="danger"
        loading={actionBusy}
        onConfirm={() => confirmAction && executeToggleActive(confirmAction.user)}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction?.kind === 'revoke_import'}
        title="Revoke Bulk Upload Access"
        description={confirmAction ? `Remove Excel bulk-upload permission from ${confirmAction.user.full_name}?` : ''}
        confirmLabel="Revoke Access"
        tone="danger"
        loading={actionBusy}
        onConfirm={() => confirmAction && executeToggleImport(confirmAction.user, 'DENY')}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  )
}

export function AuditAndSettingsPage() {
  const { hasPerm } = useAuth()
  const { notify } = useToast()
  const uid = useId()

  const canAudit = hasPerm('audit:read')
  const canSettings = hasPerm('settings:manage')

  const [logs, setLogs] = useState<any[]>([])
  const [settings, setSettings] = useState<any[]>([])
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})
  const [savingKey, setSavingKey] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const [actionFilter, setActionFilter] = useState('')
  const [entityFilter, setEntityFilter] = useState('')
  const [actorFilter, setActorFilter] = useState('')
  const [logPage, setLogPage] = useState(1)
  const [logPageSize, setLogPageSize] = useState(25)
  const [inspectLog, setInspectLog] = useState<any>(null)

  const load = useCallback(async () => {
    setError('')
    try {
      if (canAudit) {
        const qs = new URLSearchParams({ limit: '200' })
        if (actionFilter.trim()) qs.set('action', actionFilter.trim())
        if (entityFilter.trim()) qs.set('entity_type', entityFilter.trim())
        const a = await apiRequest(`/api/v1/admin/audit-logs?${qs.toString()}`)
        setLogs(a.items || [])
        setLogPage(1)
      }
      if (canSettings) {
        const s = await apiRequest('/api/v1/admin/settings')
        const items = s.items || []
        setSettings(items)
        const drafts: Record<string, string> = {}
        for (const item of items) drafts[item.key] = String(item.value)
        setDraftValues(drafts)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load audit or system rules.')
    } finally {
      setLoading(false)
    }
  }, [canAudit, canSettings, actionFilter, entityFilter])

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveSetting = async (s: any) => {
    const rawVal = draftValues[s.key] ?? ''
    let val: any = rawVal
    if (s.value_type === 'BOOLEAN') {
      val = rawVal === 'true'
    } else if (s.value_type === 'INTEGER') {
      const parsed = Number(rawVal)
      if (!Number.isInteger(parsed) || parsed < 0) {
        setError(`"${s.key}" requires a non-negative whole number.`)
        return
      }
      val = parsed
    }
    setError(''); setMsg(''); setSavingKey(s.key)
    try {
      await apiRequest(`/api/v1/admin/settings/${s.key}`, {
        method: 'PATCH',
        body: JSON.stringify({ value: val }),
      })
      setMsg(`Saved rule "${s.key}".`)
      notify(`Updated ${s.key}.`)
      await load()
    } catch (err: any) {
      setError(err.message || `Failed to save ${s.key}.`)
    } finally {
      setSavingKey('')
    }
  }

  const resetSettingDraft = (s: any) => {
    setDraftValues((prev) => ({ ...prev, [s.key]: String(s.value) }))
  }

  const filteredLogs = useMemo(() => {
    const q = actorFilter.trim().toLowerCase()
    if (!q) return logs
    return logs.filter(
      (l) =>
        (l.actor || '').toLowerCase().includes(q) ||
        (l.reason || '').toLowerCase().includes(q) ||
        (l.action || '').toLowerCase().includes(q)
    )
  }, [logs, actorFilter])

  const logSlice = filteredLogs.slice((logPage - 1) * logPageSize, logPage * logPageSize)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit History & System Rules"
        description="Immutable activity trail and explicitly saved application configuration rules."
      />

      {error && <ErrorState message={error} onRetry={load} />}
      {msg && <Alert tone="ok" onDismiss={() => setMsg('')}>{msg}</Alert>}

      {loading ? (
        <LoadingState label="Loading settings and audit logs..." rows={6} />
      ) : (
        <>
          {canSettings && (
            <div className="card min-w-0 overflow-hidden">
              <div className="border-b border-surface-line px-4 py-3">
                <h2 className="text-sm font-semibold text-brand-navy">System Rules</h2>
                <p className="text-xs font-medium text-slate-600">
                  Changes take effect only when you click Save.
                </p>
              </div>
              <div className="divide-y divide-surface-muted px-4 text-xs">
                {settings.map((s) => {
                  const currentStr = String(s.value)
                  const draftStr = draftValues[s.key] ?? currentStr
                  const isDirty = draftStr !== currentStr
                  return (
                    <div key={s.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <label htmlFor={`${uid}-set-${s.key}`} className="font-code font-semibold text-brand-navy">
                          {s.key}
                        </label>
                        {isDirty && <span className="badge-warn ml-2">Unsaved</span>}
                        <div className="mt-0.5 text-xs font-medium text-slate-600">{s.description}</div>
                      </div>
                      <div className="flex shrink-0 flex-nowrap items-center gap-2">
                        {s.value_type === 'BOOLEAN' ? (
                          <select
                            id={`${uid}-set-${s.key}`}
                            className="input-field font-code h-8 w-28 py-0 text-xs"
                            value={draftStr}
                            onChange={(e) => setDraftValues((p) => ({ ...p, [s.key]: e.target.value }))}
                          >
                            <option value="true">true</option>
                            <option value="false">false</option>
                          </select>
                        ) : (
                          <input
                            id={`${uid}-set-${s.key}`}
                            type={s.value_type === 'INTEGER' ? 'number' : 'text'}
                            className="input-field font-code h-8 w-44 py-0 text-xs"
                            value={draftStr}
                            onChange={(e) => setDraftValues((p) => ({ ...p, [s.key]: e.target.value }))}
                          />
                        )}
                        <button
                          type="button"
                          disabled={!isDirty || savingKey === s.key}
                          onClick={() => saveSetting(s)}
                          className="btn-primary btn-sm"
                        >
                          {savingKey === s.key ? 'Saving...' : 'Save'}
                        </button>
                        {isDirty && (
                          <button type="button" onClick={() => resetSettingDraft(s)} className="btn-secondary btn-sm">
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {canAudit && (
            <div className="card min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-surface-line px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-brand-navy">Append-Only Audit Log ({filteredLogs.length})</h2>
                  <p className="text-xs font-medium text-slate-600">Select Inspect to view full before/after state.</p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    load()
                  }}
                  className="flex flex-wrap items-end gap-2"
                >
                  <div>
                    <label htmlFor={`${uid}-act`} className="mb-1 block text-xs font-medium text-slate-700">Action</label>
                    <input id={`${uid}-act`} placeholder="RATE_" className="input-field font-code h-8 w-36 py-0 text-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-ent`} className="mb-1 block text-xs font-medium text-slate-700">Entity</label>
                    <input id={`${uid}-ent`} placeholder="carriers" className="input-field font-code h-8 w-32 py-0 text-xs" value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-actor`} className="mb-1 block text-xs font-medium text-slate-700">Search Actor / Reason</label>
                    <input id={`${uid}-actor`} placeholder="Filter loaded..." className="input-field h-8 w-40 py-0 text-xs" value={actorFilter} onChange={(e) => { setActorFilter(e.target.value); setLogPage(1) }} />
                  </div>
                  <button type="submit" className="btn-secondary btn-sm">Apply</button>
                </form>
              </div>
              {filteredLogs.length === 0 ? (
                <EmptyState title="No audit log entries match" description="Try broadening your action or entity filters." />
              ) : (
                <>
                  <div className="table-scroll">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-surface-line bg-surface text-slate-700">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">Timestamp (UTC)</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Actor</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Action</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Entity</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Reason</th>
                          <th scope="col" className="px-3 py-2 text-right font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-muted">
                        {logSlice.map((l) => (
                          <tr key={l.id} className="transition-colors hover:bg-surface">
                            <td className="font-code whitespace-nowrap px-3 py-2 text-slate-600">
                              {l.occurred_at?.replace('T', ' ').slice(0, 19)}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-900">{l.actor}</td>
                            <td className="px-3 py-2"><span className="badge-muted font-code">{l.action}</span></td>
                            <td className="font-code px-3 py-2 text-slate-600">{l.entity_type}</td>
                            <td className="max-w-xs break-words px-3 py-2 text-slate-700">{l.reason || '—'}</td>
                            <td className="px-3 py-2 text-right">
                              <button type="button" onClick={() => setInspectLog(l)} className="link-action">
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={logPage}
                    pageSize={logPageSize}
                    total={filteredLogs.length}
                    onPageChange={setLogPage}
                    onPageSizeChange={setLogPageSize}
                    pageSizeOptions={[25, 50, 100]}
                  />
                </>
              )}
            </div>
          )}
        </>
      )}

      <Modal
        open={!!inspectLog}
        title={inspectLog ? `Audit Event: ${inspectLog.action}` : 'Audit Event'}
        description={inspectLog ? `${inspectLog.occurred_at?.replace('T', ' ').slice(0, 19)} UTC · Actor: ${inspectLog.actor}` : undefined}
        onClose={() => setInspectLog(null)}
        maxWidthClass="max-w-2xl"
        footer={<button type="button" onClick={() => setInspectLog(null)} className="btn-secondary">Close</button>}
      >
        {inspectLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-2 rounded-md bg-surface p-3 sm:grid-cols-2">
              <div><span className="font-semibold text-slate-600">Entity:</span> <span className="font-code text-slate-900">{inspectLog.entity_type}</span></div>
              <div><span className="font-semibold text-slate-600">Entity ID:</span> <span className="font-code break-all text-slate-900">{inspectLog.entity_id || '—'}</span></div>
              <div><span className="font-semibold text-slate-600">Actor Email:</span> <span className="break-all text-slate-900">{inspectLog.actor_email || '—'}</span></div>
              <div><span className="font-semibold text-slate-600">Reason:</span> <span className="break-words text-slate-900">{inspectLog.reason || '—'}</span></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <h3 className="mb-1 font-semibold text-brand-navy">Before State</h3>
                <pre className="font-code max-h-60 overflow-auto rounded-md border border-surface-line bg-surface p-2.5 text-xs text-slate-800">
                  {inspectLog.before_state ? JSON.stringify(inspectLog.before_state, null, 2) : 'null'}
                </pre>
              </div>
              <div>
                <h3 className="mb-1 font-semibold text-brand-navy">After State</h3>
                <pre className="font-code max-h-60 overflow-auto rounded-md border border-surface-line bg-surface p-2.5 text-xs text-slate-800">
                  {inspectLog.after_state ? JSON.stringify(inspectLog.after_state, null, 2) : 'null'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
