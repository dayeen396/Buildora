import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/base/DataTable';
import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { type AuditLogRecord, iamApi } from '@/lib/iam-api';

export function AuditLogsPage() {
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);

  const logsQuery = useQuery({
    queryKey: ['iam', 'audit-logs', { action, entityType, search }],
    queryFn: () =>
      iamApi.searchAuditLogs({
        action: action || undefined,
        entityType: entityType || undefined,
        search: search || undefined,
        limit: 100,
      }),
  });

  const columns: ColumnDef<AuditLogRecord>[] = [
    {
      accessorKey: 'at',
      header: 'Timestamp',
      cell: ({ row }) => new Date(row.original.at).toLocaleString(),
    },
    {
      accessorKey: 'action',
      header: 'Action',
      cell: ({ row }) => <StatusBadge status="info" label={row.original.action} />,
    },
    { accessorKey: 'entityType', header: 'Entity' },
    {
      accessorKey: 'entityId',
      header: 'Entity ID',
      cell: ({ row }) => <code className="font-mono text-xs">{row.original.entityId ?? '—'}</code>,
    },
    {
      accessorKey: 'reason',
      header: 'Reason',
      cell: ({ row }) => row.original.reason ?? '—',
    },
    {
      id: 'inspect',
      header: 'Details',
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedLog(row.original)}>
          Diff
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Append-Only Audit Log (Auditor Only)
        </h1>
        <p className="text-sm text-slate-500">
          Immutable log of authentication events, permission changes, exports, and state
          transitions.
        </p>
      </div>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <Input
          placeholder="Action (e.g. AUTH_LOGIN)"
          value={action}
          onChange={(e) => setAction(e.target.value)}
        />
        <Input
          placeholder="Entity type (e.g. role, user)"
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
        />
        <Input
          placeholder="Free-text search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button variant="outline" onClick={() => void logsQuery.refetch()}>
          <Search className="h-4 w-4" />
          Search ({logsQuery.data?.total ?? 0})
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={logsQuery.data?.items ?? []}
        searchPlaceholder="Quick filter current page..."
        emptyMessage={logsQuery.isLoading ? 'Loading audit logs...' : 'No audit entries found.'}
      />

      {selectedLog ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Audit Entry: {selectedLog.action} ({selectedLog.requestId})
            </h2>
            <Button size="sm" variant="ghost" onClick={() => setSelectedLog(null)}>
              Close
            </Button>
          </div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Before</p>
              <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-3 font-mono text-xs">
                {JSON.stringify(selectedLog.before, null, 2)}
              </pre>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">After</p>
              <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-3 font-mono text-xs">
                {JSON.stringify(selectedLog.after, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
