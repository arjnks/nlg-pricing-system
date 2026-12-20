import React from 'react'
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
} from 'lucide-react'
import { useAuth } from '../lib/auth'

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPerm } = useAuth()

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

  return (
    <div className="flex min-h-screen bg-[#F4F6FA]">
      <aside className="flex w-60 shrink-0 flex-col bg-brand-navy text-white">
        <div className="flex h-16 items-center border-b border-white/10 bg-white px-3">
          <img
            src="/brand/naver-line-logo-light.jpg"
            alt="Naver Line"
            className="h-9 w-auto object-contain"
          />
        </div>
        <div className="border-b border-white/10 px-4 py-2 text-[10px] font-semibold uppercase tracking-widest text-amber-300">
          Internal Pricing System
        </div>
        <nav className="flex-1 space-y-0.5 px-2 py-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md border-l-4 px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'border-brand-orange bg-brand-navyDark text-white'
                    : 'border-transparent text-slate-200 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="mb-2 truncate text-xs font-semibold text-white">{user?.full_name}</div>
          <div className="mb-3 flex flex-wrap gap-1">
            {user?.roles.map((r) => (
              <span key={r} className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                {r}
              </span>
            ))}
            {hasPerm('rate:import') && !user?.roles.includes('ADMIN') && (
              <span className="rounded bg-brand-orange/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                IMPORT
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-white/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden p-6">
        <div className="mx-auto max-w-[1440px]">{children}</div>
      </main>
    </div>
  )
}
