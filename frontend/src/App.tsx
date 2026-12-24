import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { Layout } from './components/Layout'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { EnquiryComparePage } from './pages/EnquiryComparePage'
import { RateEntryPage } from './pages/RateEntryPage'
import { RateHistoryPage } from './pages/RateHistoryPage'
import { ImportsPage } from './pages/ImportsPage'
import { MastersPage } from './pages/MastersPage'
import { FxPage } from './pages/FxPage'
import { AuditAndSettingsPage, UsersAdminPage } from './pages/AdminPage'

function Protected({ children, perm }: { children: React.ReactNode; perm?: string }) {
  const { user, loading, hasPerm } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-surface text-sm font-medium text-slate-600">
        Loading NLG Pricing System...
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (perm && !hasPerm(perm)) {
    return (
      <Layout>
        <div className="alert-err">
          Access denied: you do not have permission (<span className="font-code">{perm}</span>) for this module.
        </div>
      </Layout>
    )
  }
  return <Layout>{children}</Layout>
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Protected><DashboardPage /></Protected>} />
          <Route path="/enquiry" element={<Protected perm="rate:read_current"><EnquiryComparePage /></Protected>} />
          <Route path="/history" element={<Protected perm="rate:read_history"><RateHistoryPage /></Protected>} />
          <Route path="/rates/new" element={<Protected perm="rate:create"><RateEntryPage /></Protected>} />
          <Route path="/imports" element={<Protected perm="rate:import"><ImportsPage /></Protected>} />
          <Route path="/masters" element={<Protected perm="master:read"><MastersPage /></Protected>} />
          <Route path="/fx" element={<Protected perm="fx:read"><FxPage /></Protected>} />
          <Route path="/admin/users" element={<Protected perm="user:manage"><UsersAdminPage /></Protected>} />
          <Route path="/admin/audit" element={<Protected><AuditAndSettingsPage /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
