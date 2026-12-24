import { useState } from 'react'
import { apiRequest } from '../lib/api'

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

  const runAction = async (fn: () => Promise<any>, successMsg: string, clearFn?: () => void) => {
    onError('')
    onMessage('')
    try {
      await fn()
      clearFn?.()
      onMessage(successMsg)
      await onReload()
    } catch (err: any) {
      onError(err.message || 'Operation failed')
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
            <input required placeholder="Code (40FR)" className="input-field font-code w-28 py-1.5 text-xs" value={newEq.code} onChange={(e) => setNewEq({ ...newEq, code: e.target.value })} />
            <input required placeholder="Display (40' FR)" className="input-field w-36 py-1.5 text-xs" value={newEq.name} onChange={(e) => setNewEq({ ...newEq, name: e.target.value })} />
            <input type="number" step="0.01" min="0.01" placeholder="TEU" className="input-field w-20 py-1.5 text-xs tabular-nums" value={newEq.teu_factor} onChange={(e) => setNewEq({ ...newEq, teu_factor: e.target.value })} />
            <button type="submit" className="btn-primary py-1.5 text-xs">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.equipment_types.map((e: any) => (
            <li key={e.id} className="py-2">
              {editEq?.id === e.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input className="input-field w-32 py-1 text-xs" value={editEq.display_name} onChange={(ev) => setEditEq({ ...editEq, display_name: ev.target.value })} />
                  <input type="number" step="0.01" min="0.01" className="input-field w-20 py-1 text-xs tabular-nums" value={editEq.teu_factor} onChange={(ev) => setEditEq({ ...editEq, teu_factor: ev.target.value })} />
                  <button
                    type="button"
                    className="btn-primary py-1 text-xs"
                    onClick={() =>
                      runAction(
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
                  <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setEditEq(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{e.display_name}</span>
                    <span className="font-code text-slate-500">({e.code} · {e.teu_factor} TEU)</span>
                    {!e.is_active && <span className="badge-muted">Inactive</span>}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="shrink-0 whitespace-nowrap font-semibold text-brand-navy hover:underline" onClick={() => setEditEq({ ...e })}>Edit</button>
                      <button
                        type="button"
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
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
            <input required placeholder="Code (THC)" className="input-field font-code w-24 py-1.5 text-xs" value={newCh.code} onChange={(e) => setNewCh({ ...newCh, code: e.target.value })} />
            <input required placeholder="Name" className="input-field w-36 py-1.5 text-xs" value={newCh.name} onChange={(e) => setNewCh({ ...newCh, name: e.target.value })} />
            <select className="input-field w-36 py-1.5 text-xs" value={newCh.default_basis} onChange={(e) => setNewCh({ ...newCh, default_basis: e.target.value })}>
              {CHARGE_BASES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <button type="submit" className="btn-primary py-1.5 text-xs">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.charge_types.map((c: any) => (
            <li key={c.id} className="py-2">
              {editCh?.id === c.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input className="input-field w-36 py-1 text-xs" value={editCh.name} onChange={(ev) => setEditCh({ ...editCh, name: ev.target.value })} />
                  <select className="input-field w-36 py-1 text-xs" value={editCh.default_basis} onChange={(ev) => setEditCh({ ...editCh, default_basis: ev.target.value })}>
                    {CHARGE_BASES.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <button
                    type="button"
                    className="btn-primary py-1 text-xs"
                    onClick={() =>
                      runAction(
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
                  <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setEditCh(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    <span className="font-code text-slate-500">({c.code})</span>
                    <span className="badge-muted font-code">Basis: {c.default_basis}</span>
                    {!c.is_active && <span className="badge-muted">Inactive</span>}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="shrink-0 whitespace-nowrap font-semibold text-brand-navy hover:underline" onClick={() => setEditCh({ ...c })}>Edit</button>
                      <button
                        type="button"
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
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
            <input required placeholder="Code (HAZMAT)" className="input-field font-code w-28 py-1.5 text-xs" value={newCm.code} onChange={(e) => setNewCm({ ...newCm, code: e.target.value })} />
            <input required placeholder="Name" className="input-field w-36 py-1.5 text-xs" value={newCm.name} onChange={(e) => setNewCm({ ...newCm, name: e.target.value })} />
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={newCm.is_restricted} onChange={(e) => setNewCm({ ...newCm, is_restricted: e.target.checked })} />
              Restricted
            </label>
            <button type="submit" className="btn-primary py-1.5 text-xs">Add</button>
          </form>
        )}
        <ul className="divide-y divide-surface-muted text-xs">
          {refData.commodities.map((c: any) => (
            <li key={c.id} className="py-2">
              {editCm?.id === c.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input className="input-field w-40 py-1 text-xs" value={editCm.name} onChange={(ev) => setEditCm({ ...editCm, name: ev.target.value })} />
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input type="checkbox" checked={editCm.is_restricted} onChange={(ev) => setEditCm({ ...editCm, is_restricted: ev.target.checked })} />
                    Restricted
                  </label>
                  <button
                    type="button"
                    className="btn-primary py-1 text-xs"
                    onClick={() =>
                      runAction(
                        () => apiRequest(`/api/v1/masters/commodities/${c.id}`, { method: 'PATCH', body: JSON.stringify({ name: editCm.name, is_restricted: editCm.is_restricted }) }),
                        'Commodity updated.',
                        () => setEditCm(null)
                      )
                    }
                  >
                    Save
                  </button>
                  <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setEditCm(null)}>Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{c.name}</span>
                    <span className={c.is_restricted ? 'badge-warn' : 'badge-ok'}>
                      {c.is_restricted ? 'Restricted' : 'Unrestricted'}
                    </span>
                    {!c.is_active && <span className="badge-muted">Inactive</span>}
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 gap-3">
                      <button type="button" className="shrink-0 whitespace-nowrap font-semibold text-brand-navy hover:underline" onClick={() => setEditCm({ ...c })}>Edit</button>
                      <button
                        type="button"
                        className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                        onClick={() =>
                          runAction(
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
                  () => apiRequest('/api/v1/masters/rate-categories', { method: 'POST', body: JSON.stringify(newRc) }),
                  'Rate category added.',
                  () => setNewRc({ code: '', name: '' })
                )
              }}
              className="flex flex-wrap gap-2"
            >
              <input required placeholder="Code (PROMO)" className="input-field font-code w-28 py-1.5 text-xs" value={newRc.code} onChange={(e) => setNewRc({ ...newRc, code: e.target.value })} />
              <input required placeholder="Name (Promo Rate)" className="input-field w-44 py-1.5 text-xs" value={newRc.name} onChange={(e) => setNewRc({ ...newRc, name: e.target.value })} />
              <button type="submit" className="btn-primary py-1.5 text-xs">Add</button>
            </form>
          )}
          <ul className="divide-y divide-surface-muted text-xs">
            {refData.rate_categories.map((rc: any) => (
              <li key={rc.id} className="py-2">
                {editRc?.id === rc.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input className="input-field w-44 py-1 text-xs" value={editRc.name} onChange={(ev) => setEditRc({ ...editRc, name: ev.target.value })} />
                    <button
                      type="button"
                      className="btn-primary py-1 text-xs"
                      onClick={() =>
                        runAction(
                          () => apiRequest(`/api/v1/masters/rate-categories/${rc.id}`, { method: 'PATCH', body: JSON.stringify({ name: editRc.name }) }),
                          'Rate category updated.',
                          () => setEditRc(null)
                        )
                      }
                    >
                      Save
                    </button>
                    <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setEditRc(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{rc.name}</span>
                      <span className="font-code text-slate-500">({rc.code})</span>
                      {!rc.is_active && <span className="badge-muted">Inactive</span>}
                    </div>
                    {canWrite && (
                      <div className="flex shrink-0 gap-3">
                        <button type="button" className="shrink-0 whitespace-nowrap font-semibold text-brand-navy hover:underline" onClick={() => setEditRc({ ...rc })}>Edit</button>
                        <button
                          type="button"
                          className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                          onClick={() =>
                            runAction(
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
              <input required maxLength={3} placeholder="ISO" className="input-field font-code w-20 py-1.5 text-xs uppercase" value={newCu.code} onChange={(e) => setNewCu({ ...newCu, code: e.target.value.toUpperCase() })} />
              <input required placeholder="Name" className="input-field w-36 py-1.5 text-xs" value={newCu.name} onChange={(e) => setNewCu({ ...newCu, name: e.target.value })} />
              <input required placeholder="Symbol" className="input-field w-20 py-1.5 text-xs" value={newCu.symbol} onChange={(e) => setNewCu({ ...newCu, symbol: e.target.value })} />
              <button type="submit" className="btn-primary py-1.5 text-xs">Add</button>
            </form>
          )}
          <ul className="divide-y divide-surface-muted text-xs">
            {refData.currencies.map((cu: any) => (
              <li key={cu.code} className="py-2">
                {editCu?.code === cu.code ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input className="input-field w-36 py-1 text-xs" value={editCu.name} onChange={(ev) => setEditCu({ ...editCu, name: ev.target.value })} />
                    <input className="input-field w-16 py-1 text-xs" value={editCu.symbol} onChange={(ev) => setEditCu({ ...editCu, symbol: ev.target.value })} />
                    <button
                      type="button"
                      className="btn-primary py-1 text-xs"
                      onClick={() =>
                        runAction(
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
                    <button type="button" className="btn-secondary py-1 text-xs" onClick={() => setEditCu(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-code font-semibold text-brand-navy">{cu.code}</span>
                      <span className="text-slate-700">{cu.name} ({cu.symbol})</span>
                      {!cu.is_active && <span className="badge-muted">Inactive</span>}
                    </div>
                    {canWrite && (
                      <div className="flex shrink-0 gap-3">
                        <button type="button" className="shrink-0 whitespace-nowrap font-semibold text-brand-navy hover:underline" onClick={() => setEditCu({ ...cu })}>Edit</button>
                        <button
                          type="button"
                          className="shrink-0 whitespace-nowrap font-medium text-slate-600 hover:underline"
                          onClick={() =>
                            runAction(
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
