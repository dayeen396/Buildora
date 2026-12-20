import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi } from '@/lib/iam-api';

export function AccessScopePage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('iam.access.manage');

  const usersQuery = useQuery({ queryKey: ['iam', 'users'], queryFn: iamApi.listUsers });
  const [selectedUserId, setSelectedUserId] = useState('');
  const [allBranchesAccess, setAllBranchesAccess] = useState(false);
  const [allProjectsAccess, setAllProjectsAccess] = useState(false);
  const [branchIdsText, setBranchIdsText] = useState('');
  const [projectIdsText, setProjectIdsText] = useState('');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedUser = useMemo(
    () => (usersQuery.data ?? []).find((u) => u.id === selectedUserId) ?? usersQuery.data?.[0],
    [usersQuery.data, selectedUserId],
  );

  useEffect(() => {
    if (selectedUser) {
      setSelectedUserId(selectedUser.id);
      setAllBranchesAccess(selectedUser.allBranchesAccess);
      setAllProjectsAccess(selectedUser.allProjectsAccess);
      setBranchIdsText(selectedUser.branchIds.join(', '));
      setProjectIdsText(selectedUser.projectIds.join(', '));
    }
  }, [selectedUser]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!selectedUser) throw new Error('Select a user');
      const parseUuidList = (raw: string) =>
        raw
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
      return iamApi.updateUserAccess(selectedUser.id, {
        allBranchesAccess,
        allProjectsAccess,
        branchIds: parseUuidList(branchIdsText),
        projectIds: parseUuidList(projectIdsText),
      });
    },
    onSuccess: async () => {
      setMessage({ type: 'ok', text: 'Branch & project access scope updated.' });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'users'] });
    },
    onError: (err) => {
      setMessage({
        type: 'err',
        text: err instanceof ApiClientError ? err.userMessage : 'Failed to update access scope.',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Project & Branch Access Scope
        </h1>
        <p className="text-sm text-slate-500">
          Control which branches and projects each user can access within their company.
        </p>
      </div>

      {message ? (
        <div
          className={`rounded-md border px-3 py-2 text-sm ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="max-w-2xl space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div className="space-y-1">
          <label htmlFor="scope-user" className="text-xs font-medium text-slate-700">
            Select User
          </label>
          <select
            id="scope-user"
            className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={selectedUser?.id ?? ''}
            onChange={(e) => {
              setSelectedUserId(e.target.value);
              setMessage(null);
            }}
          >
            {(usersQuery.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} — {u.email}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 rounded-md border border-slate-200 p-3 text-sm">
            <input
              type="checkbox"
              checked={allBranchesAccess}
              disabled={!canManage}
              onChange={(e) => setAllBranchesAccess(e.target.checked)}
            />
            All company branches
          </label>
          <label className="flex items-center gap-2 rounded-md border border-slate-200 p-3 text-sm">
            <input
              type="checkbox"
              checked={allProjectsAccess}
              disabled={!canManage}
              onChange={(e) => setAllProjectsAccess(e.target.checked)}
            />
            All company projects
          </label>
        </div>

        <div className="space-y-1">
          <label htmlFor="branch-ids" className="text-xs font-medium text-slate-700">
            Assigned Branch UUIDs (comma-separated)
          </label>
          <Input
            id="branch-ids"
            value={branchIdsText}
            disabled={!canManage || allBranchesAccess}
            onChange={(e) => setBranchIdsText(e.target.value)}
            placeholder="22222222-2222-4222-8222-222222222201"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="project-ids" className="text-xs font-medium text-slate-700">
            Assigned Project UUIDs (comma-separated)
          </label>
          <Input
            id="project-ids"
            value={projectIdsText}
            disabled={!canManage || allProjectsAccess}
            onChange={(e) => setProjectIdsText(e.target.value)}
            placeholder="33333333-3333-4333-8333-333333333301"
          />
        </div>

        {canManage ? (
          <div className="flex justify-end">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              Save Access Scope
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
