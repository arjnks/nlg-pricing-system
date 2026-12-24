import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  sublabel?: string
}

interface Props {
  options: SelectOption[]
  value: string
  onChange: (val: string) => void
  placeholder?: string
  allowClear?: boolean
  disabled?: boolean
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  allowClear = false,
  disabled = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const selected = options.find((o) => o.value === value)
  const q = query.trim().toLowerCase()
  const filtered = q
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(q))
      )
    : options

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="input-field flex items-center justify-between gap-2 text-left disabled:bg-slate-100"
      >
        <span className={selected ? 'min-w-0 truncate text-slate-900' : 'min-w-0 truncate text-slate-500'}>
          {selected ? `${selected.label}${selected.sublabel ? ` (${selected.sublabel})` : ''}` : placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && selected && !disabled && (
            <X
              className="h-3.5 w-3.5 text-slate-500 hover:text-slate-800"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
                setQuery('')
              }}
            />
          )}
          <ChevronDown className="h-4 w-4 text-slate-500" />
        </span>
      </button>

      {open && (
        <div className="fade-group absolute z-40 mt-1 w-full rounded-md border border-surface-line bg-white shadow-elevated">
          <div className="flex items-center border-b border-surface-line px-2.5 py-2 focus-within:ring-2 focus-within:ring-inset focus-within:ring-brand-navy/30">
            <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-slate-500" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type to search..."
              className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder-slate-500 focus:outline-none"
            />
          </div>
          <ul className="max-h-60 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs font-medium text-slate-500">No matches found</li>
            ) : (
              filtered.map((o) => (
                <li key={o.value}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(o.value)
                      setOpen(false)
                      setQuery('')
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm transition-colors hover:bg-surface-muted ${
                      o.value === value ? 'bg-status-infoBg font-medium text-brand-navy' : 'text-slate-800'
                    }`}
                  >
                    <span className="min-w-0 truncate">{o.label}</span>
                    {o.sublabel && (
                      <span className="font-code shrink-0 text-xs font-medium text-slate-500">
                        {o.sublabel}
                      </span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
