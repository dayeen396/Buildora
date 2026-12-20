import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ConfirmDialog } from '@/components/base/ConfirmDialog';
import { DataTable } from '@/components/base/DataTable';
import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { type ActiveSessionRecord, iamApi } from '@/lib/iam-api';

export function SecuritySessionsPage() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [confirmSignOutOthers, setConfirmSignOutOthers] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['iam', 'sessions'],
    queryFn: iamApi.listSessions,
  });

  const logoutOthersMutation = useMutation({
    mutationFn: iamApi.logoutOthers,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['iam', 'sessions'] });
    },
  });

  const revokeOneMutation = useMutation({
    mutationFn: iamApi.revokeSession,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['iam', 'sessions'] });
    },
  });

  const columns: ColumnDef<ActiveSessionRecord>[] = [
    {
      id: 'device',
      header: 'Device / Agent',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="max-w-xs truncate">{row.original.userAgent ?? 'Unknown client'}</span>
          {row.original.isCurrent ? <StatusBadge status="active" label="Current" /> : null}
        </div>
      ),
    },
    { accessorKey: 'ip', header: 'IP Address', cell: ({ row }) => row.original.ip ?? '—' },
    {
      accessorKey: 'lastActivityAt',
      header: 'Last Active',
      cell: ({ row }) => new Date(row.original.lastActivityAt).toLocaleString(),
    },
    {
      accessorKey: 'expiresAt',
      header: 'Absolute Expiry',
      cell: ({ row }) => new Date(row.original.expiresAt).toLocaleString(),
    },
    {
      id: 'revoke',
      header: 'Action',
      cell: ({ row }) =>
        row.original.isCurrent ? (
          '—'
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => revokeOneMutation.mutate(row.original.id)}
          >
            Revoke
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Active Sessions & MFA
          </h1>
          <p className="text-sm text-slate-500">
            Manage your authenticator app and remotely sign out other devices.
          </p>
        </div>
        <div className="flex gap-2">
          {!session?.mfaEnrolled ? (
            <Button variant="outline" size="sm" asChild>
              <Link to="/mfa-setup">
                <ShieldCheck className="h-4 w-4" />
                Enable MFA
              </Link>
            </Button>
          ) : null}
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setConfirmSignOutOthers(true)}
            disabled={logoutOthersMutation.isPending}
          >
            <LogOut className="h-4 w-4" />
            Sign Out Other Devices
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={sessionsQuery.data ?? []}
        searchPlaceholder="Filter sessions..."
        emptyMessage="No active sessions."
      />

      <ConfirmDialog
        open={confirmSignOutOthers}
        onOpenChange={setConfirmSignOutOthers}
        title="Sign out all other devices?"
        description="Every other active session for your account will be immediately revoked."
        destructive
        confirmLabel="Sign Out Others"
        onConfirm={() => {
          logoutOthersMutation.mutate();
        }}
      />
    </div>
  );
}
