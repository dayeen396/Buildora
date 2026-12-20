import { CheckCircle2, Copy, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi } from '@/lib/iam-api';

export function MfaSetupPage() {
  const navigate = useNavigate();
  const { session, refreshSession, logout } = useAuth();
  const [enrollment, setEnrollment] = useState<{
    otpauthUrl: string;
    qrCodeDataUrl: string;
    manualEntryKey: string;
  } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!session) return;
    let active = true;
    iamApi
      .startMfaEnroll()
      .then((res) => {
        if (active) setEnrollment(res);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiClientError ? err.userMessage : 'Failed to start MFA setup.');
        }
      });
    return () => {
      active = false;
    };
  }, [session]);

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await iamApi.confirmMfaEnroll(code.trim());
      setRecoveryCodes(res.recoveryCodes);
      await refreshSession();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-slate-900" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Set up Multi-Factor Authentication
            </h1>
            <p className="text-xs text-slate-500">
              Scan the QR code in your authenticator app and enter the 6-digit code.
            </p>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        {recoveryCodes ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>MFA enabled! Save these single-use recovery codes somewhere safe.</span>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-sm">
              {recoveryCodes.map((rc) => (
                <div key={rc} className="rounded bg-white px-2.5 py-1.5 text-center shadow-2xs">
                  {rc}
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                onClick={() => void navigator.clipboard?.writeText(recoveryCodes.join('\n'))}
              >
                <Copy className="h-4 w-4" />
                Copy Recovery Codes
              </Button>
              <Button className="flex-1" onClick={() => navigate('/', { replace: true })}>
                Continue to Buildora
              </Button>
            </div>
          </div>
        ) : enrollment ? (
          <form onSubmit={(e) => void handleConfirm(e)} className="mt-5 space-y-4">
            <div className="flex flex-col items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <img
                src={enrollment.qrCodeDataUrl}
                alt="TOTP QR Code"
                className="h-48 w-48 rounded border border-slate-200 bg-white p-2"
              />
              <div className="w-full text-center">
                <p className="text-xs text-slate-500">Manual entry key</p>
                <code className="mt-1 inline-block break-all rounded bg-white px-2.5 py-1 font-mono text-xs text-slate-900">
                  {enrollment.manualEntryKey}
                </code>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="totp-code" className="text-xs font-medium text-slate-700">
                6-digit authenticator code
              </label>
              <Input
                id="totp-code"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="font-mono tracking-widest"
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
                {submitting ? 'Verifying...' : 'Verify & Activate MFA'}
              </Button>
            </div>
          </form>
        ) : (
          <p className="mt-6 text-sm text-slate-500">Generating MFA enrollment QR code...</p>
        )}
      </div>
    </div>
  );
}
