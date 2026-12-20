import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus, ShieldAlert } from 'lucide-react';
import { useState } from 'react';

import { ConfirmDialog } from '@/components/base/ConfirmDialog';
import { DataTable } from '@/components/base/DataTable';
import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi, type IamUserRecord, type RoleAssignmentRequestRecord } from '@/lib/iam-api';

export function UsersPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const canCreate = hasPermission('iam.users.create');
  const canManage = hasPermission('iam.users.manage');
  const canViewRequests = hasPermission('iam.role_requests.view');
  const canCreateRequests = hasPermission('iam.role_requests.create');
  const canApproveRequests = hasPermission('iam.role_requests.approve');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create user form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoleId, setNewRoleId] = useState('');

  // Dual-admin role request form state
  const [reqTargetUserId, setReqTargetUserId] = useState('');
  const [reqRoleId, setReqRoleId] = useState('');
  const [reqReason, setReqReason] = useState('');

  // Approval confirmation dialog state
  const [confirmRequest, setConfirmRequest] = useState<{
    id: string;
    action: 'approve' | 'reject';
    label: string;
  } | null>(null);

  const usersQuery = useQuery({ queryKey: ['iam', 'users'], queryFn: iamApi.listUsers });
  const rolesQuery = useQuery({
    queryKey: ['iam', 'roles'],
    queryFn: iamApi.listRoles,
    enabled: hasPermission('iam.roles.view'),
  });
  const requestsQuery = useQuery({
    queryKey: ['iam', 'role-requests'],
    queryFn: iamApi.listRoleRequests,
    enabled: canViewRequests,
  });

  const createUserMutation = useMutation({
    mutationFn: iamApi.createUser,
    onSuccess: async () => {
      setErrorMsg(null);
      setSuccessMsg('User created successfully.');
      setShowCreateForm(false);
      setNewFullName('');
      setNewEmail('');
      setNewPassword('');
      setNewRoleId('');
      await queryClient.invalidateQueries({ queryKey: ['iam', 'users'] });
    },
    onError: (err) => {
      setSuccessMsg(null);
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Failed to create user.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      iamApi.updateUser(id, { isActive }),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ['iam', 'users'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Failed to update user.');
    },
  });

  const createRequestMutation = useMutation({
    mutationFn: iamApi.createRoleRequest,
    onSuccess: async () => {
      setErrorMsg(null);
      setSuccessMsg('Role assignment request submitted for second-admin approval.');
      setReqReason('');
      await queryClient.invalidateQueries({ queryKey: ['iam', 'role-requests'] });
    },
    onError: (err) => {
      setSuccessMsg(null);
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Failed to submit request.');
    },
  });

  const reviewRequestMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) =>
      action === 'approve' ? iamApi.approveRoleRequest(id) : iamApi.rejectRoleRequest(id),
    onSuccess: async () => {
      setErrorMsg(null);
      setSuccessMsg('Role assignment request reviewed.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['iam', 'role-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['iam', 'users'] }),
      ]);
    },
    onError: (err) => {
      setSuccessMsg(null);
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Failed to review request.');
    },
  });

  const userColumns: ColumnDef<IamUserRecord>[] = [
    { accessorKey: 'fullName', header: 'Name' },
    { accessorKey: 'email', header: 'Email' },
    {
      id: 'roles',
      header: 'Roles',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.roles.map((r) => (
            <StatusBadge key={r.id} status="open" label={r.name} />
          ))}
        </div>
      ),
    },
    {
      accessorKey: 'mfaEnabled',
      header: 'MFA',
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.mfaEnabled ? 'active' : 'pending'}
          label={row.original.mfaEnabled ? 'Enabled' : 'Not enrolled'}
        />
      ),
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.isActive ? 'active' : 'void'}
          label={row.original.isActive ? 'Active' : 'Disabled'}
        />
      ),
    },
    ...(canManage
      ? [
          {
            id: 'actions',
            header: 'Actions',
            cell: ({ row }: { row: { original: IamUserRecord } }) => (
              <Button
                variant="outline"
                size="sm"
                disabled={row.original.id === session?.user.id}
                onClick={() =>
                  toggleActiveMutation.mutate({
                    id: row.original.id,
                    isActive: !row.original.isActive,
                  })
                }
              >
                {row.original.isActive ? 'Disable' : 'Activate'}
              </Button>
            ),
          },
        ]
      : []),
  ];

  const requestColumns: ColumnDef<RoleAssignmentRequestRecord>[] = [
    {
      id: 'target',
      header: 'Target User',
      cell: ({ row }) => `${row.original.targetUser.fullName} (${row.original.targetUser.email})`,
    },
    {
      id: 'role',
      header: 'Requested Role',
      cell: ({ row }) => row.original.role.name,
    },
    {
      id: 'requester',
      header: 'Requested By',
      cell: ({ row }) => row.original.requestedBy.fullName,
    },
    { accessorKey: 'reason', header: 'Reason' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    ...(canApproveRequests
      ? [
          {
            id: 'review',
            header: 'Review',
            cell: ({ row }: { row: { original: RoleAssignmentRequestRecord } }) => {
              const req = row.original;
              const isSelf =
                req.requestedBy.id === session?.user.id || req.targetUser.id === session?.user.id;
              if (req.status !== 'PENDING') return '—';
              return (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    disabled={isSelf}
                    title={isSelf ? 'A second administrator must approve' : 'Approve request'}
                    onClick={() =>
                      setConfirmRequest({
                        id: req.id,
                        action: 'approve',
                        label: `Grant ${req.role.name} to ${req.targetUser.fullName}`,
                      })
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={isSelf}
                    onClick={() =>
                      setConfirmRequest({
                        id: req.id,
                        action: 'reject',
                        label: `Reject ${req.role.name} for ${req.targetUser.fullName}`,
                      })
                    }
                  >
                    Reject
                  </Button>
                </div>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Users & Role Approvals
          </h1>
          <p className="text-sm text-slate-500">
            Manage company users. Granting finance-posting roles requires dual-admin approval.
          </p>
        </div>
        {canCreate ? (
          <Button size="sm" onClick={() => setShowCreateForm((prev) => !prev)}>
            <Plus className="h-4 w-4" />
            New User
          </Button>
        ) : null}
      </div>

      {errorMsg ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {errorMsg}
        </div>
      ) : null}
      {successMsg ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {successMsg}
        </div>
      ) : null}

      {showCreateForm && canCreate ? (
        <form
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            createUserMutation.mutate({
              fullName: newFullName,
              email: newEmail,
              password: newPassword,
              roleIds: newRoleId ? [newRoleId] : [],
              allBranchesAccess: false,
              allProjectsAccess: false,
            });
          }}
        >
          <Input
            placeholder="Full name"
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            required
          />
          <Input
            type="email"
            placeholder="Email address"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            required
          />
          <Input
            type="password"
            placeholder="Initial password (min 10 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={10}
            required
          />
          <select
            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={newRoleId}
            onChange={(e) => setNewRoleId(e.target.value)}
          >
            <option value="">Initial non-finance role (optional)</option>
            {(rolesQuery.data ?? [])
              .filter((r) => !r.hasFinancePostingPermissions)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => setShowCreateForm(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createUserMutation.isPending}>
              Create User
            </Button>
          </div>
        </form>
      ) : null}

      <DataTable
        columns={userColumns}
        data={usersQuery.data ?? []}
        searchPlaceholder="Search users..."
        emptyMessage={usersQuery.isLoading ? 'Loading users...' : 'No users found.'}
      />

      {canViewRequests ? (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Finance Role Assignment Requests (Dual-Admin Control)
            </h2>
          </div>

          {canCreateRequests ? (
            <form
              className="grid gap-3 sm:grid-cols-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!reqTargetUserId || !reqRoleId) return;
                createRequestMutation.mutate({
                  targetUserId: reqTargetUserId,
                  roleId: reqRoleId,
                  reason: reqReason,
                });
              }}
            >
              <select
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={reqTargetUserId}
                onChange={(e) => setReqTargetUserId(e.target.value)}
                required
              >
                <option value="">Select user...</option>
                {(usersQuery.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
              <select
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={reqRoleId}
                onChange={(e) => setReqRoleId(e.target.value)}
                required
              >
                <option value="">Select role...</option>
                {(rolesQuery.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {r.hasFinancePostingPermissions ? ' (Finance Posting)' : ''}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Business reason (min 5 chars)"
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                minLength={5}
                required
              />
              <Button type="submit" disabled={createRequestMutation.isPending}>
                Request Approval
              </Button>
            </form>
          ) : null}

          <DataTable
            columns={requestColumns}
            data={requestsQuery.data ?? []}
            searchPlaceholder="Filter requests..."
            emptyMessage="No role assignment requests."
          />
        </section>
      ) : null}

      <ConfirmDialog
        open={confirmRequest !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmRequest(null);
        }}
        title={
          confirmRequest?.action === 'approve'
            ? 'Approve role assignment?'
            : 'Reject role assignment?'
        }
        description={confirmRequest?.label ?? ''}
        destructive={confirmRequest?.action === 'reject'}
        confirmLabel={confirmRequest?.action === 'approve' ? 'Approve' : 'Reject'}
        onConfirm={() => {
          if (!confirmRequest) return;
          reviewRequestMutation.mutate({
            id: confirmRequest.id,
            action: confirmRequest.action,
          });
        }}
      />
    </div>
  );
}
