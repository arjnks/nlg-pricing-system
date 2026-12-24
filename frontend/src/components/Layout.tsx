import React, { useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Search,
  History,
  PlusCircle,
  Upload,
  Database,
  RefreshCw,
  ShieldCheck,
  LogOut,
  Users,
  Menu,
  X,
} from 'lucide-react'
import { useAuth } from '../lib/auth'

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPerm } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/enquiry', label: 'Enquiry & Compare', icon: Search, show: hasPerm('rate:read_current') },
    { to: '/history', label: 'Rate History', icon: History, show: hasPerm('rate:read_history') },
    { to: '/rates/new', label: 'Rate Entry', icon: PlusCircle, show: hasPerm('rate:create') },
    { to: '/imports', label: 'Bulk Excel Import', icon: Upload, show: hasPerm('rate:import') },
    { to: '/masters', label: 'Master Data', icon: Database, show: hasPerm('master:read') },
    { to: '/fx', label: 'FX Rates', icon: RefreshCw, show: hasPerm('fx:read') },
    { to: '/admin/users', label: 'Users & RBAC', icon: Users, show: hasPerm('user:manage') },
    { to: '/admin/audit', label: 'Audit & Settings', icon: ShieldCheck, show: hasPerm('audit:read') || hasPerm('settings:manage') },
  ].filter((i) => i.show)

  const sidebarContent = (
    <div className="flex h-full flex-col bg-brand-navy text-white">
      <div className="flex h-16 shrink-0 items-center justify-between bg-white px-4">
        <img
          src="/brand/naver-line-logo-light.jpg"
          alt="Naver Line"
          width={140}
          height={36}
          decoding="sync"
          fetchPriority="high"
          className="h-9 w-auto bg-white object-contain"
        />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 pt-4 pb-2 text-xs font-semibold uppercase tracking-wider text-brand-amber">
        Internal Pricing
      </div>

      <nav className="flex-1 space-y-1 px-4 py-2" aria-label="Primary navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `relative -mx-2 flex items-center gap-2.5 whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium transition-colors duration-150 ${
                isActive
                  ? 'bg-brand-navyDark text-white shadow-navy before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-1 before:rounded-r before:bg-brand-orange'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-4 py-4">
        <div className="border-t border-white/10 pt-3">
          <div className="mb-1.5 truncate text-xs font-semibold text-white" title={user?.full_name}>
            {user?.full_name}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {user?.roles.map((r) => (
              <span key={r} className="font-code rounded bg-white/15 px-1.5 py-0.5 text-xs font-medium text-brand-amber">
                {r}
              </span>
            ))}
            {hasPerm('rate:import') && !user?.roles.includes('ADMIN') && (
              <span className="font-code rounded bg-brand-orange px-1.5 py-0.5 text-xs font-semibold text-white">
                IMPORT
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-white/25 px-3 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-[100svh] w-full flex-col bg-surface lg:flex-row">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-surface-line bg-white px-4 lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-brand-navy transition-colors hover:bg-surface-muted"
          >
            <Menu className="h-5 w-5" />
          </button>
          <img
            src="/brand/naver-line-logo-light.jpg"
            alt="Naver Line"
            width={117}
            height={30}
            decoding="sync"
            fetchPriority="high"
            className="h-7 w-auto shrink-0 bg-white object-contain"
          />
        </div>
        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-brand-navy">
          Pricing
        </span>
      </header>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fade-group fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-brand-navyDark/55"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-[100svh] w-64 max-w-[82vw] shrink-0 shadow-elevated">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 lg:sticky lg:top-0 lg:block lg:h-[100svh]">
        {sidebarContent}
      </aside>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto w-full max-w-[1440px] min-w-0">{children}</div>
      </main>
    </div>
  )
}
