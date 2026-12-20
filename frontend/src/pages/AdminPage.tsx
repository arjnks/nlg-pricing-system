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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Users & Role-Based Access Control</h1>
        <p className="text-xs text-slate-500">Bulk Excel upload (`rate:import`) must be explicitly granted per employee; Pricing role alone does not enable it.</p>
      </div>
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>}
      {msg && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{msg}</div>}

      <form onSubmit={createUser} className="card grid grid-cols-1 gap-2 p-4 md:grid-cols-6">
        <input required placeholder="Full name" className="input-field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        <input required placeholder="Email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input required type="password" minLength={8} placeholder="Password (8+)" className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <select className="input-field" value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value })}>
          <option value="GENERAL">General Employee (Read-Only)</option>
          <option value="PRICING">Pricing Department</option>
          <option value="ADMIN">Administrator</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={form.grant_bulk_import} onChange={(e) => setForm({ ...form, grant_bulk_import: e.target.checked })} />
          Grant Bulk Import
        </label>
        <button type="submit" className="btn-primary">Create User</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Bulk Import</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2 font-medium text-brand-navy">{u.full_name}</td>
                <td className="px-3 py-2">{u.email}</td>
                <td className="px-3 py-2">{u.roles.join(', ')}</td>
                <td className="px-3 py-2">
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${u.has_bulk_import ? 'bg-brand-orange/15 text-brand-orangeDark' : 'bg-slate-100 text-slate-500'}`}>
                    {u.has_bulk_import ? 'ALLOWED' : 'DENIED'}
                  </span>
                </td>
                <td className="px-3 py-2">{u.is_active ? 'Active' : 'Disabled'}</td>
                <td className="px-3 py-2 text-right space-x-3">
                  {!u.roles.includes('ADMIN') && (
                    <button type="button" onClick={() => toggleImport(u)} className="text-brand-orange hover:underline">
                      {u.has_bulk_import ? 'Revoke Import' : 'Grant Import'}
                    </button>
                  )}
                  <button type="button" onClick={() => toggleActive(u)} className="text-brand-navy hover:underline">
                    {u.is_active ? 'Disable' : 'Enable'}
                  </button>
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
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-brand-navy">Audit History & System Settings</h1>
      {msg && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{msg}</div>}

      {hasPerm('settings:manage') && (
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Configurable Business Rules (`system_settings`)</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {settings.map((s) => (
              <div key={s.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-semibold text-brand-navy">{s.key}</div>
                  <div className="text-[11px] text-slate-500">{s.description}</div>
                </div>
                <div className="flex items-center gap-2">
                  {s.value_type === 'BOOLEAN' ? (
                    <select className="input-field w-28 py-1 text-xs" defaultValue={String(s.value)} onChange={(e) => updateSetting(s.key, e.target.value, s.value_type)}>
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </select>
                  ) : (
                    <input
                      className="input-field w-48 py-1 text-xs"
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
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-brand-navy">Append-Only Audit Log</h2>
            <div className="flex gap-2">
              <input placeholder="Filter action (e.g. RATE_)" className="input-field w-52 py-1 text-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
              <button type="button" onClick={load} className="btn-secondary py-1 text-xs">Filter</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr><th className="py-1.5 pr-2">Timestamp (UTC)</th><th className="py-1.5 pr-2">Actor</th><th className="py-1.5 pr-2">Action</th><th className="py-1.5 pr-2">Entity</th><th className="py-1.5">Reason / Summary</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-500">{l.occurred_at?.replace('T', ' ').slice(0, 19)}</td>
                    <td className="py-1.5 pr-2 font-medium">{l.actor}</td>
                    <td className="py-1.5 pr-2"><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">{l.action}</span></td>
                    <td className="py-1.5 pr-2 text-slate-600">{l.entity_type}</td>
                    <td className="py-1.5 max-w-md truncate text-slate-600">{l.reason || JSON.stringify(l.after_state || '')}</td>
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
