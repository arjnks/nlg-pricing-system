import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  sublabel?: string
}

interface Props {
  id?: string
  ariaLabel?: string
  options: SelectOption[]
  value: string
  onChange: (val: string) => void
  placeholder?: string
  allowClear?: boolean
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  customValue?: string
  onCreateCustom?: (text: string) => void
}

export function SearchableSelect({
  id,
  ariaLabel,
  options,
  value,
  onChange,
  placeholder = 'Select...',
  allowClear = false,
  disabled = false,
  required = false,
  invalid = false,
  customValue = '',
  onCreateCustom,
}: Props) {
  const reactId = useId()
  const triggerId = id || `${reactId}-trigger`
  const listboxId = `${reactId}-listbox`

  const [open, setOpen] = useState(false)
  const [flipUp, setFlipUp] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const selected = useMemo(() => options.find((o) => o.value === value), [options, value])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q))
    )
  }, [options, query])

  const trimmedQuery = query.trim()
  const showCreate =
    !!onCreateCustom &&
    trimmedQuery.length > 0 &&
    !options.some((o) => o.label.toLowerCase() === trimmedQuery.toLowerCase())

  const totalItems = filtered.length + (showCreate ? 1 : 0)

  useEffect(() => {
    if (!open) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setFlipUp(spaceBelow < 280 && spaceAbove > spaceBelow)
    }
    const selIdx = filtered.findIndex((o) => o.value === value)
    setActiveIndex(selIdx >= 0 ? selIdx : 0)
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [open])

  useEffect(() => {
    if (!open || !listRef.current) return
    const el = listRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const closeMenu = (restoreFocus = false) => {
    setOpen(false)
    setQuery('')
    if (restoreFocus) triggerRef.current?.focus()
  }

  const selectOption = (val: string) => {
    onChange(val)
    closeMenu(true)
  }

  const commitCustom = () => {
    if (onCreateCustom && trimmedQuery) {
      onCreateCustom(trimmedQuery)
      closeMenu(true)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (!disabled) setOpen(true)
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeMenu(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (totalItems > 0) setActiveIndex((i) => (i + 1) % totalItems)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (totalItems > 0) setActiveIndex((i) => (i - 1 + totalItems) % totalItems)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActiveIndex(Math.max(0, totalItems - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (showCreate && activeIndex === filtered.length) {
        commitCustom()
      } else if (filtered[activeIndex]) {
        selectOption(filtered[activeIndex].value)
      }
    } else if (e.key === 'Tab') {
      closeMenu(false)
    }
  }

  const displayLabel = selected
    ? `${selected.label}${selected.sublabel ? ` (${selected.sublabel})` : ''}`
    : customValue
    ? `${customValue} (Manual)`
    : ''

  const hasClearable = allowClear && !disabled && (!!selected || !!customValue)
  const activeOptionId = totalItems > 0 ? `${listboxId}-opt-${activeIndex}` : undefined

  return (
    <div ref={containerRef} className="relative min-w-0">
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? listboxId : undefined}
          aria-label={ariaLabel}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          onClick={() => !disabled && setOpen((o) => !o)}
          onKeyDown={handleKeyDown}
          className={`input-field flex items-center justify-between gap-2 text-left ${
            hasClearable ? 'pr-16' : 'pr-9'
          } ${invalid ? 'border-status-errSolid focus:border-status-errSolid focus:ring-status-errSolid/20' : ''}`}
        >
          <span className={displayLabel ? 'min-w-0 truncate text-slate-900' : 'min-w-0 truncate text-slate-500'}>
            {displayLabel || placeholder}
          </span>
        </button>

        <div className="pointer-events-none absolute right-2 flex items-center gap-1">
          {hasClearable && (
            <button
              type="button"
              aria-label="Clear selection"
              onClick={() => {
                onChange('')
                onCreateCustom?.('')
                setQuery('')
                triggerRef.current?.focus()
              }}
              className="pointer-events-auto rounded p-1 text-slate-500 transition-colors hover:bg-surface-muted hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-500 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </div>
      </div>

      {open && (
        <div
          className={`fade-group absolute left-0 right-0 z-40 rounded-md border border-surface-line bg-white shadow-elevated ${
            flipUp ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          <div className="flex items-center border-b border-surface-line px-2.5 py-2 focus-within:ring-2 focus-within:ring-inset focus-within:ring-brand-navy/25">
            <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Filter options"
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              placeholder={onCreateCustom ? 'Search or type a new name...' : 'Type to search...'}
              className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder-slate-500 focus:outline-none"
            />
          </div>
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            className="max-h-60 overflow-y-auto py-1"
          >
            {totalItems === 0 ? (
              <li className="px-3 py-2.5 text-xs font-medium text-slate-600">No matches found</li>
            ) : (
              <>
                {filtered.map((o, idx) => {
                  const isActive = idx === activeIndex
                  const isSelected = o.value === value
                  return (
                    <li
                      key={o.value}
                      id={`${listboxId}-opt-${idx}`}
                      data-idx={idx}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectOption(o.value)}
                      className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${
                        isActive ? 'bg-surface-muted' : ''
                      } ${isSelected ? 'font-semibold text-brand-navy' : 'text-slate-800'}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-brand-navy opacity-100' : 'opacity-0'}`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 truncate">{o.label}</span>
                      </span>
                      {o.sublabel && (
                        <span className="font-code shrink-0 text-xs font-medium text-slate-600">
                          {o.sublabel}
                        </span>
                      )}
                    </li>
                  )
                })}
                {showCreate && (
                  <li
                    id={`${listboxId}-opt-${filtered.length}`}
                    data-idx={filtered.length}
                    role="option"
                    aria-selected={false}
                    onMouseEnter={() => setActiveIndex(filtered.length)}
                    onClick={commitCustom}
                    className={`flex cursor-pointer items-center gap-2 border-t border-surface-line px-3 py-2 text-sm font-medium text-brand-navy transition-colors ${
                      activeIndex === filtered.length ? 'bg-status-infoBg' : ''
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">Use manual name: &ldquo;{trimmedQuery}&rdquo;</span>
                  </li>
                )}
              </>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
