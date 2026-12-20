import { type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { useAuth } from '@/context/AuthContext';

export interface ProtectedRouteProps {
  children: ReactNode;
  requiredPermission?: string;
}

export function ProtectedRoute({ children, requiredPermission }: ProtectedRouteProps) {
  const { session, isLoading, hasPermission } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (session.mfaRequired && !session.mfaEnrolled) {
    return <Navigate to="/mfa-setup" replace />;
  }

  if (session.mfaRequired && !session.mfaVerified) {
    return <Navigate to="/mfa-verify" replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        <h2 className="font-semibold">Access Restricted</h2>
        <p className="mt-1">
          Your role does not grant <code className="font-mono">{requiredPermission}</code>.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
