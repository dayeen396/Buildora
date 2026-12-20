import { type HealthResponse, healthResponseSchema, TIER1_MODULES } from '@buildora/shared';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { ConfirmDialog } from '@/components/base/ConfirmDialog';
import { DataTable } from '@/components/base/DataTable';
import { MoneyInput } from '@/components/base/MoneyInput';
import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';

interface SystemCheckRow {
  component: string;
  status: string;
  detail: string;
}

const columns: ColumnDef<SystemCheckRow>[] = [
  {
    accessorKey: 'component',
    header: 'Component',
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: 'detail',
    header: 'Detail',
  },
];

async function fetchHealth(): Promise<HealthResponse> {
  const raw = await apiClient.get<unknown>('/healthz');
  return healthResponseSchema.parse(raw);
}

export function SystemStatusPage() {
  const { session } = useAuth();
  const [sampleAmount, setSampleAmount] = useState('1000.00');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const healthQuery = useQuery({
    queryKey: ['healthz'],
    queryFn: fetchHealth,
  });

  const rows: SystemCheckRow[] = healthQuery.data
    ? [
        {
          component: 'API Service',
          status: healthQuery.data.status,
          detail: `Business date (${healthQuery.data.businessDate})`,
        },
        {
          component: 'PostgreSQL',
          status: healthQuery.data.database.connected ? 'ok' : 'error',
          detail: healthQuery.data.database.connected ? 'Connected' : 'Disconnected',
        },
        {
          component: 'Database Migrations',
          status: healthQuery.data.database.migrations.hasFailedMigrations
            ? 'error'
            : healthQuery.data.database.migrations.appliedCount > 0
              ? 'ok'
              : 'degraded',
          detail: `${healthQuery.data.database.migrations.appliedCount} applied (${healthQuery.data.database.migrations.latestMigration ?? 'none'})`,
        },
      ]
    : [];

  const permittedModules = TIER1_MODULES.filter((mod) =>
    (session?.user.permissions ?? []).some((perm) => perm.startsWith(`${mod}.`)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Workspace Overview
          </h1>
          <p className="text-sm text-slate-500">
            Signed in as <strong>{session?.user.fullName}</strong> ({session?.user.email}) —{' '}
            {session?.user.permissions.length ?? 0} active permissions across{' '}
            {permittedModules.length} module(s).
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void healthQuery.refetch()}
          disabled={healthQuery.isFetching}
        >
          <RefreshCw className={`h-4 w-4 ${healthQuery.isFetching ? 'animate-spin' : ''}`} />
          Refresh Health
        </Button>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Your Accessible Modules & Scope</h2>
        <p className="mt-1 text-xs text-slate-500">
          Company: <code className="font-mono">{session?.user.companyId}</code> · Branches:{' '}
          {session?.user.scope.allBranches
            ? 'All branches'
            : `${session?.user.scope.branchIds.length ?? 0} assigned`}{' '}
          · Projects:{' '}
          {session?.user.scope.allProjects
            ? 'All projects'
            : `${session?.user.scope.projectIds.length ?? 0} assigned`}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {permittedModules.map((mod) => (
            <StatusBadge key={mod} status="open" label={mod} />
          ))}
        </div>
      </section>

      {healthQuery.isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {healthQuery.error instanceof ApiClientError
            ? `${healthQuery.error.userMessage} (Request ID: ${healthQuery.error.requestId})`
            : 'Unable to fetch /healthz status.'}
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Filter system checks..."
        emptyMessage={healthQuery.isLoading ? 'Checking system health...' : 'No health data.'}
      />

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">
          Money Input Verification (Strings Only)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Uses decimal.js half-up rounding on blur. Current string value:{' '}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
            {sampleAmount || '""'}
          </code>
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="sm:w-64">
            <MoneyInput
              aria-label="Sample money input"
              value={sampleAmount}
              onChange={setSampleAmount}
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)}>
            Reset via ConfirmDialog
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Reset sample amount?"
        description="This verifies the base ConfirmDialog primitive."
        confirmLabel="Reset to 0.00"
        onConfirm={() => setSampleAmount('0.00')}
      />
    </div>
  );
}
