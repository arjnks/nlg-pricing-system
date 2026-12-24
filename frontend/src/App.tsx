import React, { Suspense, lazy } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { AuthProvider, useAuth } from './lib/auth'
import { MastersCacheProvider } from './lib/mastersCache'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ui/States'
import { ToastProvider } from './components/ui/Toast'

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const EnquiryComparePage = lazy(() => import('./pages/EnquiryComparePage').then((m) => ({ default: m.EnquiryComparePage })))
const RateEntryPage = lazy(() => import('./pages/RateEntryPage').then((m) => ({ default: m.RateEntryPage })))
const RateHistoryPage = lazy(() => import('./pages/RateHistoryPage').then((m) => ({ default: m.RateHistoryPage })))
const ImportsPage = lazy(() => import('./pages/ImportsPage').then((m) => ({ default: m.ImportsPage })))
const MastersPage = lazy(() => import('./pages/MastersPage').then((m) => ({ default: m.MastersPage })))
const FxPage = lazy(() => import('./pages/FxPage').then((m) => ({ default: m.FxPage })))
const UsersAdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.UsersAdminPage })))
const AuditAndSettingsPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AuditAndSettingsPage })))

function BootScreen({ message = 'Loading NLG Pricing System...' }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-login-ambient flex min-h-[100svh] flex-col items-center justify-center gap-4 px-4"
    >
      <div className="rounded-lg border border-surface-line bg-white px-6 py-5 shadow-card">
        <img
          src="/brand/naver-line-logo-light.jpg"
          alt="Naver Line"
          width={160}
          height={41}
          decoding="sync"
          fetchPriority="high"
          className="mx-auto h-10 w-auto bg-white object-contain"
        />
        <p className="mt-3 text-center text-xs font-medium text-slate-600">{message}</p>
      </div>
    </div>
  )
}

function AccessDenied({ label }: { label: string }) {
  return (
    <Layout>
      <div className="card mx-auto mt-8 max-w-lg p-6 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-status-errBg text-status-errSolid">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-base font-bold text-brand-navy">Access Restricted</h1>
        <p className="mt-1.5 text-xs font-medium text-slate-600">
          Your account does not have permission to open {label}. Contact your administrator if you need access.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link to="/" className="btn-primary">Back to Dashboard</Link>
          <Link to="/enquiry" className="btn-secondary">Open Enquiry</Link>
        </div>
      </div>
    </Layout>
  )
}

function Protected({
  children,
  perm,
  anyOf,
  moduleLabel = 'this module',
}: {
  children: React.ReactNode
  perm?: string
  anyOf?: string[]
  moduleLabel?: string
}) {
  const { user, loading, hasPerm } = useAuth()
  if (loading) return <BootScreen />
  if (!user) return <Navigate to="/login" replace />
  if (perm && !hasPerm(perm)) return <AccessDenied label={moduleLabel} />
  if (anyOf && !anyOf.some((code) => hasPerm(code))) return <AccessDenied label={moduleLabel} />
  return <Layout>{children}</Layout>
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MastersCacheProvider>
          <ToastProvider>
            <BrowserRouter>
              <Suspense fallback={<BootScreen message="Loading view..." />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/" element={<Protected><DashboardPage /></Protected>} />
                  <Route path="/enquiry" element={<Protected perm="rate:read_current" moduleLabel="Enquiry & Compare"><EnquiryComparePage /></Protected>} />
                  <Route path="/history" element={<Protected perm="rate:read_history" moduleLabel="Rate History"><RateHistoryPage /></Protected>} />
                  <Route path="/rates/new" element={<Protected perm="rate:create" moduleLabel="Rate Entry"><RateEntryPage /></Protected>} />
                  <Route path="/imports" element={<Protected perm="rate:import" moduleLabel="Bulk Excel Import"><ImportsPage /></Protected>} />
                  <Route path="/masters" element={<Protected perm="master:read" moduleLabel="Master Data"><MastersPage /></Protected>} />
                  <Route path="/fx" element={<Protected perm="fx:read" moduleLabel="FX Rates"><FxPage /></Protected>} />
                  <Route path="/admin/users" element={<Protected perm="user:manage" moduleLabel="Users & Permissions"><UsersAdminPage /></Protected>} />
                  <Route
                    path="/admin/audit"
                    element={
                      <Protected anyOf={['audit:read', 'settings:manage']} moduleLabel="Audit & System Rules">
                        <AuditAndSettingsPage />
                      </Protected>
                    }
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </ToastProvider>
        </MastersCacheProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
