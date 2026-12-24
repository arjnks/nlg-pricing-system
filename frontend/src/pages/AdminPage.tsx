import React, { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'
import { useAuth } from '../lib/auth'

export function UsersAdminPage() {
  const [users, setUsers] = useState<any[]>([])
  const [form, setForm] = useState({ email: '', full_name: '', password: '', department: 'Pricing', role_code: 'PRICING', grant_bulk_import: false })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = async () => {
    const res = await apiRequest('/api/v1/admin/users')
    setUsers(res.items || [])
  }

  useEffect(() => { load() }, [])

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await apiRequest('/api/v1/admin/users', { method: 'POST', body: JSON.stringify(form) })
      setForm({ email: '', full_name: '', password: '', department: 'Pricing', role_code: 'PRICING', grant_bulk_import: false })
      setMsg('Employee account created.')
      load()
    } catch (err: any) { setError(err.message) }
  }

  const toggleImport = async (u: any) => {
    const nextEffect = u.has_bulk_import ? 'DENY' : 'ALLOW'
    await apiRequest(`/api/v1/admin/users/${u.id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({
        permission_code: 'rate:import',
        effect: nextEffect,
        reason: `Admin toggled bulk import permission to ${nextEffect}`,
      }),
    })
    load()
  }

  const toggleActive = async (u: any) => {
    await apiRequest(`/api/v1/admin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !u.is_active }),
    })
    load()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Users & Role-Based Access Control</h1>
        <p className="text-xs font-medium text-slate-600">
          Bulk Excel upload (<span className="font-code">rate:import</span>) must be explicitly granted per employee; Pricing role alone does not enable it.
        </p>
      </div>
      {error && <div className="alert-err">{error}</div>}
      {msg && <div className="alert-ok">{msg}</div>}

      <form onSubmit={createUser} className="card grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input required placeholder="Full name" className="input-field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        <input required placeholder="Email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input required type="password" minLength={8} placeholder="Password (8+)" className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <select className="input-field" value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value })}>
          <option value="GENERAL">General Employee (Read-Only)</option>
          <option value="PRICING">Pricing Department</option>
          <option value="ADMIN">Administrator</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <input type="checkbox" checked={form.grant_bulk_import} onChange={(e) => setForm({ ...form, grant_bulk_import: e.target.checked })} />
          Grant Bulk Import
        </label>
        <button type="submit" className="btn-primary">Create User</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-line bg-surface text-slate-600">
            <tr>
              <th className="px-3 py-2 font-semibold">Employee</th>
              <th className="px-3 py-2 font-semibold">Email</th>
              <th className="px-3 py-2 font-semibold">Role</th>
              <th className="px-3 py-2 font-semibold">Bulk Import</th>
              <th className="px-3 py-2 font-semibold">Status</th>
              <th className="px-3 py-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-muted">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2 font-semibold text-brand-navy">{u.full_name}</td>
                <td className="break-all px-3 py-2 text-slate-700">{u.email}</td>
                <td className="font-code px-3 py-2 text-slate-700">{u.roles.join(', ')}</td>
                <td className="px-3 py-2">
                  <span className={u.has_bulk_import ? 'badge-warn font-code' : 'badge-muted font-code'}>
                    {u.has_bulk_import ? 'ALLOWED' : 'DENIED'}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <span className={u.is_active ? 'badge-ok' : 'badge-muted'}>
                    {u.is_active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-3">
                    {!u.roles.includes('ADMIN') && (
                      <button type="button" onClick={() => toggleImport(u)} className="shrink-0 whitespace-nowrap font-semibold text-brand-orangeDark hover:underline">
                        {u.has_bulk_import ? 'Revoke Import' : 'Grant Import'}
                      </button>
                    )}
                    <button type="button" onClick={() => toggleActive(u)} className="shrink-0 whitespace-nowrap font-medium text-brand-navy hover:underline">
                      {u.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function AuditAndSettingsPage() {
  const { hasPerm } = useAuth()
  const [logs, setLogs] = useState<any[]>([])
  const [settings, setSettings] = useState<any[]>([])
  const [actionFilter, setActionFilter] = useState('')
  const [msg, setMsg] = useState('')

  const load = async () => {
    if (hasPerm('audit:read')) {
      const qs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : ''
      const a = await apiRequest(`/api/v1/admin/audit-logs${qs}`)
      setLogs(a.items || [])
    }
    if (hasPerm('settings:manage')) {
      const s = await apiRequest('/api/v1/admin/settings')
      setSettings(s.items || [])
    }
  }

  useEffect(() => { load() }, [])

  const updateSetting = async (key: string, rawVal: string, vtype: string) => {
    let val: any = rawVal
    if (vtype === 'BOOLEAN') val = rawVal === 'true'
    else if (vtype === 'INTEGER') val = parseInt(rawVal, 10)
    await apiRequest(`/api/v1/admin/settings/${key}`, { method: 'PATCH', body: JSON.stringify({ value: val }) })
    setMsg(`Updated ${key}.`)
    load()
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-brand-navy">Audit History & System Settings</h1>
      {msg && <div className="alert-ok">{msg}</div>}

      {hasPerm('settings:manage') && (
        <div className="card min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">
            Configurable Business Rules (<span className="font-code">system_settings</span>)
          </h2>
          <div className="divide-y divide-surface-muted text-xs">
            {settings.map((s) => (
              <div key={s.key} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="font-code font-semibold text-brand-navy">{s.key}</div>
                  <div className="text-xs font-medium text-slate-600">{s.description}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {s.value_type === 'BOOLEAN' ? (
                    <select className="input-field font-code w-28 py-1 text-xs" defaultValue={String(s.value)} onChange={(e) => updateSetting(s.key, e.target.value, s.value_type)}>
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </select>
                  ) : (
                    <input
                      className="input-field font-code w-48 py-1 text-xs"
                      defaultValue={String(s.value)}
                      onBlur={(e) => {
                        if (e.target.value !== String(s.value)) updateSetting(s.key, e.target.value, s.value_type)
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasPerm('audit:read') && (
        <div className="card min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-brand-navy">Append-Only Audit Log</h2>
            <div className="flex flex-wrap gap-2">
              <input placeholder="Filter action (e.g. RATE_)" className="input-field font-code w-52 py-1.5 text-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
              <button type="button" onClick={load} className="btn-secondary">Filter</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-line text-slate-600">
                <tr>
                  <th className="py-2 pr-2 font-semibold">Timestamp (UTC)</th>
                  <th className="py-2 pr-2 font-semibold">Actor</th>
                  <th className="py-2 pr-2 font-semibold">Action</th>
                  <th className="py-2 pr-2 font-semibold">Entity</th>
                  <th className="py-2 font-semibold">Reason / Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-muted">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="font-code whitespace-nowrap py-2 pr-2 text-slate-500">{l.occurred_at?.replace('T', ' ').slice(0, 19)}</td>
                    <td className="py-2 pr-2 font-medium text-slate-800">{l.actor}</td>
                    <td className="py-2 pr-2"><span className="badge-muted font-code">{l.action}</span></td>
                    <td className="font-code py-2 pr-2 text-slate-600">{l.entity_type}</td>
                    <td className="max-w-md break-words py-2 text-slate-600">{l.reason || JSON.stringify(l.after_state || '')}</td>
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
