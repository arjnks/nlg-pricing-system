import { useState } from 'react'
import { apiRequest } from '../lib/api'
import { StatusBadge } from './ui/StatusBadge'

const CHARGE_BASES = [
  'UNKNOWN',
  'PER_CONTAINER',
  'PER_TEU',
  'PER_BL',
  'PER_SHIPMENT',
  'PER_MT',
  'FLAT',
]

interface Props {
  refData: any
  canWrite: boolean
  onReload: () => Promise<void>
  onMessage: (msg: string) => void
  onError: (err: string) => void
}

export function ReferenceMastersTab({ refData, canWrite, onReload, onMessage, onError }: Props) {
  const [newEq, setNewEq] = useState({ code: '', name: '', teu_factor: '1.00' })
  const [newCh, setNewCh] = useState({ code: '', name: '', default_basis: 'UNKNOWN' })
  const [newCm, setNewCm] = useState({ code: '', name: '', is_restricted: true })
  const [newRc, setNewRc] = useState({ code: '', name: '' })
  const [newCu, setNewCu] = useState({ code: '', name: '', symbol: '', minor_unit: '2' })

  const [editEq, setEditEq] = useState<any>(null)
  const [editCh, setEditCh] = useState<any>(null)
  const [editCm, setEditCm] = useState<any>(null)
  const [editRc, setEditRc] = useState<any>(null)
  const [editCu, setEditCu] = useState<any>(null)
  const [busyKey, setBusyKey] = useState<string>('')

  const runAction = async (key: string, fn: () => Promise<any>, successMsg: string, clearFn?: () => void) => {
    onError('')
    onMessage('')
    setBusyKey(key)
    try {
      await fn()
      clearFn?.()
      onMessage(successMsg)
      await onReload()
    } catch (err: any) {
      onError(err.message || 'Operation failed')
    } finally {
      setBusyKey('')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 1. Equipment Types */}
      <div className="card min-w-0 space-y-3 p-4">
        <h2 className="text-sm font-semibold text-brand-navy">Equipment Types ({refData.equipment_types.length})</h2>
        {canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              runAction(
                'add-eq',
                () =>
                  apiRequest('/api/v1/masters/equipment-types', {
                    method: 'POST',
                    body: JSON.stringify({
                      code: newEq.code,
                      name: newEq.name,
                      teu_factor: parseFloat(newEq.teu_factor) || 1.0,
                    }),
                  }),
                'Equipment type added.',
                () => setNewEq({ code: '', name: '', teu_factor: '1.00' })
              )
            }}
            className="flex flex-wrap gap-2"
          >
            <input required aria-label="New equipment code" placeholder="Code (40FR)" className="input-field font-code h-8 w-28 py-0 text-xs" value={newEq.code} onChange={(e) => setNewEq({ ...newEq, code: e.target.value })} />
            <input required aria-label="New equipment display name" placeholder="Display (40' FR)" className="input-field h-8 w-36 py-0 text-xs" value={newEq.name} onChange={(e) => setNewEq({ ...newEq, name: e.target.value })} />
            <input type="number" step="0.01" min="0.01" aria-label="TEU factor" placeholder="TEU" className="input-field h-8 w-20 py-0 text-xs tabular-nums" value={newEq.teu_factor} onChange={(e) => setNewEq({ ...newEq, teu_factor: e.target.value })} />
            <button type="submit" disabled={busyKey === 'add-eq'} className="btn-primary btn-sm">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.equipment_types.map((e: any) => (
            <li key={e.id} className="py-2">
              {editEq?.id === e.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Edit equipment display name" className="input-field h-8 w-32 py-0 text-xs" value={editEq.display_name} onChange={(ev) => setEditEq({ ...editEq, display_name: ev.target.value })} />
                  <input aria-label="Edit TEU factor" type="number" step="0.01" min="0.01" className="input-field h-8 w-20 py-0 text-xs tabular-nums" value={editEq.teu_factor} onChange={(ev) => setEditEq({ ...editEq, teu_factor: ev.target.value })} />
                  <button
                    type="button"
                    disabled={busyKey === `eq-${e.id}`}
                    className="btn-primary btn-sm"
                    onClick={() =>
                      runAction(
                        `eq-${e.id}`,
                        () =>
                          apiRequest(`/api/v1/masters/equipment-types/${e.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              display_name: editEq.display_name,
                              teu_factor: parseFloat(editEq.teu_factor),
                            }),
                          }),
                        'Equipment type updated.',
                        () => setEditEq(null)
                      )
                    }
                  >
                    Save
                  </button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setEditEq(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{e.display_name}</span>
                    <span className="font-code text-slate-600">({e.code} · {e.teu_factor} TEU)</span>
                    {!e.is_active && <StatusBadge status="INACTIVE" />}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="link-action" onClick={() => setEditEq({ ...e })}>Edit</button>
                      <button
                        type="button"
                        disabled={busyKey === `eq-t-${e.id}`}
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
                            `eq-t-${e.id}`,
                            () => apiRequest(`/api/v1/masters/equipment-types/${e.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !e.is_active }) }),
                            `Equipment type ${e.is_active ? 'deactivated' : 'activated'}.`
                          )
                        }
                      >
                        {e.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* 2. Charge Types */}
      <div className="card min-w-0 space-y-3 p-4">
        <h2 className="text-sm font-semibold text-brand-navy">Charge Types ({refData.charge_types.length})</h2>
        {canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              runAction(
                'add-ch',
                () =>
                  apiRequest('/api/v1/masters/charge-types', {
                    method: 'POST',
                    body: JSON.stringify({ code: newCh.code, name: newCh.name, default_basis: newCh.default_basis }),
                  }),
                'Charge type added.',
                () => setNewCh({ code: '', name: '', default_basis: 'UNKNOWN' })
              )
            }}
            className="flex flex-wrap gap-2"
          >
            <input required aria-label="New charge code" placeholder="Code (THC)" className="input-field font-code h-8 w-24 py-0 text-xs" value={newCh.code} onChange={(e) => setNewCh({ ...newCh, code: e.target.value })} />
            <input required aria-label="New charge name" placeholder="Name" className="input-field h-8 w-36 py-0 text-xs" value={newCh.name} onChange={(e) => setNewCh({ ...newCh, name: e.target.value })} />
            <select aria-label="Default charge basis" className="input-field h-8 w-36 py-0 text-xs" value={newCh.default_basis} onChange={(e) => setNewCh({ ...newCh, default_basis: e.target.value })}>
              {CHARGE_BASES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <button type="submit" disabled={busyKey === 'add-ch'} className="btn-primary btn-sm">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.charge_types.map((c: any) => (
            <li key={c.id} className="py-2">
              {editCh?.id === c.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Edit charge name" className="input-field h-8 w-36 py-0 text-xs" value={editCh.name} onChange={(ev) => setEditCh({ ...editCh, name: ev.target.value })} />
                  <select aria-label="Edit charge basis" className="input-field h-8 w-36 py-0 text-xs" value={editCh.default_basis} onChange={(ev) => setEditCh({ ...editCh, default_basis: ev.target.value })}>
                    {CHARGE_BASES.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <button
                    type="button"
                    disabled={busyKey === `ch-${c.id}`}
                    className="btn-primary btn-sm"
                    onClick={() =>
                      runAction(
                        `ch-${c.id}`,
                        () =>
                          apiRequest(`/api/v1/masters/charge-types/${c.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ name: editCh.name, default_basis: editCh.default_basis }),
                          }),
                        'Charge type updated.',
                        () => setEditCh(null)
                      )
                    }
                  >
                    Save
                  </button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setEditCh(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    <span className="font-code text-slate-600">({c.code})</span>
                    <span className="badge-muted font-code">Basis: {c.default_basis}</span>
                    {!c.is_active && <StatusBadge status="INACTIVE" />}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="link-action" onClick={() => setEditCh({ ...c })}>Edit</button>
                      <button
                        type="button"
                        disabled={busyKey === `ch-t-${c.id}`}
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
                            `ch-t-${c.id}`,
                            () => apiRequest(`/api/v1/masters/charge-types/${c.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !c.is_active }) }),
                            `Charge type ${c.is_active ? 'deactivated' : 'activated'}.`
                          )
                        }
                      >
                        {c.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* 3. Commodities */}
      <div className="card min-w-0 space-y-3 p-4">
        <h2 className="text-sm font-semibold text-brand-navy">Commodities ({refData.commodities.length})</h2>
        {canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              runAction(
                'add-cm',
                () =>
                  apiRequest('/api/v1/masters/commodities', {
                    method: 'POST',
                    body: JSON.stringify({ code: newCm.code, name: newCm.name, is_restricted: newCm.is_restricted }),
                  }),
                'Commodity added.',
                () => setNewCm({ code: '', name: '', is_restricted: true })
              )
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input required aria-label="New commodity code" placeholder="Code (HAZMAT)" className="input-field font-code h-8 w-28 py-0 text-xs" value={newCm.code} onChange={(e) => setNewCm({ ...newCm, code: e.target.value })} />
            <input required aria-label="New commodity name" placeholder="Name" className="input-field h-8 w-36 py-0 text-xs" value={newCm.name} onChange={(e) => setNewCm({ ...newCm, name: e.target.value })} />
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={newCm.is_restricted} onChange={(e) => setNewCm({ ...newCm, is_restricted: e.target.checked })} />
              Restricted
            </label>
            <button type="submit" disabled={busyKey === 'add-cm'} className="btn-primary btn-sm">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.commodities.map((c: any) => (
            <li key={c.id} className="py-2">
              {editCm?.id === c.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Edit commodity name" className="input-field h-8 w-40 py-0 text-xs" value={editCm.name} onChange={(ev) => setEditCm({ ...editCm, name: ev.target.value })} />
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input type="checkbox" checked={editCm.is_restricted} onChange={(ev) => setEditCm({ ...editCm, is_restricted: ev.target.checked })} />
                    Restricted
                  </label>
                  <button
                    type="button"
                    disabled={busyKey === `cm-${c.id}`}
                    className="btn-primary btn-sm"
                    onClick={() =>
                      runAction(
                        `cm-${c.id}`,
                        () => apiRequest(`/api/v1/masters/commodities/${c.id}`, { method: 'PATCH', body: JSON.stringify({ name: editCm.name, is_restricted: editCm.is_restricted }) }),
                        'Commodity updated.',
                        () => setEditCm(null)
                      )
                    }
                  >
                    Save
                  </button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setEditCm(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    <span className={c.is_restricted ? 'badge-warn' : 'badge-ok'}>
                      {c.is_restricted ? 'Restricted' : 'Unrestricted'}
                    </span>
                    {!c.is_active && <StatusBadge status="INACTIVE" />}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="link-action" onClick={() => setEditCm({ ...c })}>Edit</button>
                      <button
                        type="button"
                        disabled={busyKey === `cm-t-${c.id}`}
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
                            `cm-t-${c.id}`,
                            () => apiRequest(`/api/v1/masters/commodities/${c.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !c.is_active }) }),
                            `Commodity ${c.is_active ? 'deactivated' : 'activated'}.`
                          )
                        }
                      >
                        {c.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* 4. Rate Categories & Currencies */}
      <div className="min-w-0 space-y-4">
        <div className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold text-brand-navy">Rate Categories ({refData.rate_categories.length})</h2>
          {canWrite && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                runAction(
                  'add-rc',
                  () => apiRequest('/api/v1/masters/rate-categories', { method: 'POST', body: JSON.stringify(newRc) }),
                  'Rate category added.',
                  () => setNewRc({ code: '', name: '' })
                )
              }}
              className="flex flex-wrap gap-2"
            >
              <input required aria-label="New rate category code" placeholder="Code (PROMO)" className="input-field font-code h-8 w-28 py-0 text-xs" value={newRc.code} onChange={(e) => setNewRc({ ...newRc, code: e.target.value })} />
              <input required aria-label="New rate category name" placeholder="Name (Promo Rate)" className="input-field h-8 w-44 py-0 text-xs" value={newRc.name} onChange={(e) => setNewRc({ ...newRc, name: e.target.value })} />
              <button type="submit" disabled={busyKey === 'add-rc'} className="btn-primary btn-sm">Add</button>
            </form>
          )}
          <ul className="divide-y divide-surface-muted text-xs">
            {refData.rate_categories.map((rc: any) => (
              <li key={rc.id} className="py-2">
                {editRc?.id === rc.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Edit rate category name" className="input-field h-8 w-44 py-0 text-xs" value={editRc.name} onChange={(ev) => setEditRc({ ...editRc, name: ev.target.value })} />
                    <button
                      type="button"
                      disabled={busyKey === `rc-${rc.id}`}
                      className="btn-primary btn-sm"
                      onClick={() =>
                        runAction(
                          `rc-${rc.id}`,
                          () => apiRequest(`/api/v1/masters/rate-categories/${rc.id}`, { method: 'PATCH', body: JSON.stringify({ name: editRc.name }) }),
                          'Rate category updated.',
                          () => setEditRc(null)
                        )
                      }
                    >
                      Save
                    </button>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => setEditRc(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{rc.name}</span>
                      <span className="font-code text-slate-600">({rc.code})</span>
                      {!rc.is_active && <StatusBadge status="INACTIVE" />}
                    </div>
                    {canWrite && (
                      <div className="flex shrink-0 gap-3">
                        <button type="button" className="link-action" onClick={() => setEditRc({ ...rc })}>Edit</button>
                        <button
                          type="button"
                          disabled={busyKey === `rc-t-${rc.id}`}
                          className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                          onClick={() =>
                            runAction(
                              `rc-t-${rc.id}`,
                              () => apiRequest(`/api/v1/masters/rate-categories/${rc.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !rc.is_active }) }),
                              `Rate category ${rc.is_active ? 'deactivated' : 'activated'}.`
                            )
                          }
                        >
                          {rc.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold text-brand-navy">Currencies ({refData.currencies.length})</h2>
          {canWrite && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                runAction(
                  'add-cu',
                  () =>
                    apiRequest('/api/v1/masters/currencies', {
                      method: 'POST',
                      body: JSON.stringify({
                        code: newCu.code,
                        name: newCu.name,
                        symbol: newCu.symbol,
                        minor_unit: parseInt(newCu.minor_unit, 10) || 2,
                      }),
                    }),
                  'Currency added.',
                  () => setNewCu({ code: '', name: '', symbol: '', minor_unit: '2' })
                )
              }}
              className="flex flex-wrap gap-2"
            >
              <input required maxLength={3} aria-label="ISO currency code" placeholder="ISO" className="input-field font-code h-8 w-20 py-0 text-xs uppercase" value={newCu.code} onChange={(e) => setNewCu({ ...newCu, code: e.target.value.toUpperCase() })} />
              <input required aria-label="Currency name" placeholder="Name" className="input-field h-8 w-36 py-0 text-xs" value={newCu.name} onChange={(e) => setNewCu({ ...newCu, name: e.target.value })} />
              <input required aria-label="Currency symbol" placeholder="Symbol" className="input-field h-8 w-20 py-0 text-xs" value={newCu.symbol} onChange={(e) => setNewCu({ ...newCu, symbol: e.target.value })} />
              <button type="submit" disabled={busyKey === 'add-cu'} className="btn-primary btn-sm">Add</button>
            </form>
          )}
          <ul className="divide-y divide-surface-muted text-xs">
            {refData.currencies.map((cu: any) => (
              <li key={cu.code} className="py-2">
                {editCu?.code === cu.code ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Edit currency name" className="input-field h-8 w-36 py-0 text-xs" value={editCu.name} onChange={(ev) => setEditCu({ ...editCu, name: ev.target.value })} />
                    <input aria-label="Edit currency symbol" className="input-field h-8 w-16 py-0 text-xs" value={editCu.symbol} onChange={(ev) => setEditCu({ ...editCu, symbol: ev.target.value })} />
                    <button
                      type="button"
                      disabled={busyKey === `cu-${cu.code}`}
                      className="btn-primary btn-sm"
                      onClick={() =>
                        runAction(
                          `cu-${cu.code}`,
                          () =>
                            apiRequest(`/api/v1/masters/currencies/${cu.code}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ name: editCu.name, symbol: editCu.symbol }),
                            }),
                          'Currency updated.',
                          () => setEditCu(null)
                        )
                      }
                    >
                      Save
                    </button>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => setEditCu(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-code font-semibold text-brand-navy">{cu.code}</span>
                      <span className="text-slate-700">{cu.name} ({cu.symbol})</span>
                      {!cu.is_active && <StatusBadge status="INACTIVE" />}
                    </div>
                    {canWrite && (
                      <div className="flex shrink-0 gap-3">
                        <button type="button" className="link-action" onClick={() => setEditCu({ ...cu })}>Edit</button>
                        <button
                          type="button"
                          disabled={busyKey === `cu-t-${cu.code}`}
                          className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                          onClick={() =>
                            runAction(
                              `cu-t-${cu.code}`,
                              () => apiRequest(`/api/v1/masters/currencies/${cu.code}`, { method: 'PATCH', body: JSON.stringify({ is_active: !cu.is_active }) }),
                              `Currency ${cu.is_active ? 'deactivated' : 'activated'}.`
                            )
                          }
                        >
                          {cu.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
