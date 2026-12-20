import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useMemo } from 'react';

import { ApiClientError } from '@/lib/api-client';
import { type AuthSessionResponse, iamApi } from '@/lib/iam-api';

interface AuthContextValue {
  session: AuthSessionResponse | null;
  isLoading: boolean;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: readonly string[]) => boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AUTH_ME_QUERY_KEY = ['iam', 'auth', 'me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: async (): Promise<AuthSessionResponse | null> => {
      try {
        return await iamApi.me();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const session = meQuery.data ?? null;

  const permissionSet = useMemo(
    () => new Set(session?.mfaVerified ? session.user.permissions : []),
    [session],
  );

  const hasPermission = useCallback(
    (permission: string) => permissionSet.has(permission),
    [permissionSet],
  );

  const hasAnyPermission = useCallback(
    (permissions: readonly string[]) => permissions.some((p) => permissionSet.has(p)),
    [permissionSet],
  );

  const refreshSession = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await iamApi.logout();
    } finally {
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, null);
      queryClient.clear();
    }
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isLoading: meQuery.isLoading,
      hasPermission,
      hasAnyPermission,
      refreshSession,
      logout,
    }),
    [session, meQuery.isLoading, hasPermission, hasAnyPermission, refreshSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
