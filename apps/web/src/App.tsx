import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { AuthProvider } from '@/context/AuthContext';
import { queryClient } from '@/lib/query-client';
import { AccessScopePage } from '@/pages/AccessScopePage';
import { AuditLogsPage } from '@/pages/AuditLogsPage';
import { LoginPage } from '@/pages/LoginPage';
import { MfaSetupPage } from '@/pages/MfaSetupPage';
import { MfaVerifyPage } from '@/pages/MfaVerifyPage';
import { RolesMatrixPage } from '@/pages/RolesMatrixPage';
import { SecuritySessionsPage } from '@/pages/SecuritySessionsPage';
import { SystemStatusPage } from '@/pages/SystemStatusPage';
import { UsersPage } from '@/pages/UsersPage';

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/mfa-setup" element={<MfaSetupPage />} />
            <Route path="/mfa-verify" element={<MfaVerifyPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<SystemStatusPage />} />
              <Route
                path="/iam/users"
                element={
                  <ProtectedRoute requiredPermission="iam.users.view">
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/iam/roles"
                element={
                  <ProtectedRoute requiredPermission="iam.roles.view">
                    <RolesMatrixPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/iam/access"
                element={
                  <ProtectedRoute requiredPermission="iam.access.view">
                    <AccessScopePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/iam/audit-logs"
                element={
                  <ProtectedRoute requiredPermission="iam.audit_logs.view">
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/security" element={<SecuritySessionsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
