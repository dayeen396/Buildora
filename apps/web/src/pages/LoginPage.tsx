import { loginRequestSchema, type LoginRequest } from '@buildora/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Lock } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi } from '@/lib/iam-api';

export function LoginPage() {
  const navigate = useNavigate();
  const { session, refreshSession } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  if (session) {
    if (session.mfaRequired && !session.mfaEnrolled) {
      return <Navigate to="/mfa-setup" replace />;
    }
    if (session.mfaRequired && !session.mfaVerified) {
      return <Navigate to="/mfa-verify" replace />;
    }
    return <Navigate to="/" replace />;
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await iamApi.login(values);
      await refreshSession();
      if (res.mfaRequired && !res.mfaEnrolled) {
        navigate('/mfa-setup', { replace: true });
      } else if (res.mfaRequired && !res.mfaVerified) {
        navigate('/mfa-verify', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.userMessage);
      } else {
        setServerError('Unable to sign in. Please try again.');
      }
    }
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5 text-slate-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Buildora Construction ERP</h1>
            <p className="text-xs text-slate-500">Sign in to your company workspace</p>
          </div>
        </div>

        {serverError ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {serverError}
          </div>
        ) : null}

        <form onSubmit={(e) => void onSubmit(e)} className="mt-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="email" className="text-xs font-medium text-slate-700">
              Email address
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="name@company.com"
              {...form.register('email')}
            />
            {form.formState.errors.email ? (
              <p className="text-xs text-red-600">{form.formState.errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="text-xs font-medium text-slate-700">
              Password
            </label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...form.register('password')}
            />
            {form.formState.errors.password ? (
              <p className="text-xs text-red-600">{form.formState.errors.password.message}</p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            <Lock className="h-4 w-4" />
            {form.formState.isSubmitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  );
}
