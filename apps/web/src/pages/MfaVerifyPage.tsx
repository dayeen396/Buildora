import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi } from '@/lib/iam-api';

export function MfaVerifyPage() {
  const navigate = useNavigate();
  const { session, refreshSession, logout } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (session.mfaVerified) {
    return <Navigate to="/" replace />;
  }
  if (!session.mfaEnrolled) {
    return <Navigate to="/mfa-setup" replace />;
  }

  const handleVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await iamApi.verifyMfa(code.trim());
      await refreshSession();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-6 w-6 text-slate-900" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">MFA Verification</h1>
            <p className="text-xs text-slate-500">
              Enter your 6-digit authenticator code or a single-use recovery code.
            </p>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleVerify(e)} className="mt-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="mfa-code" className="text-xs font-medium text-slate-700">
              Verification or recovery code
            </label>
            <Input
              id="mfa-code"
              autoFocus
              placeholder="123456 or ABCD-EF01"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="font-mono"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            >
              Sign out
            </Button>
            <Button type="submit" disabled={submitting || code.trim().length < 6}>
              {submitting ? 'Verifying...' : 'Verify'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
