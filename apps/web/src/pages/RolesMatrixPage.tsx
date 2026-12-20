import { PERMISSION_ACTIONS } from '@buildora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { ApiClientError } from '@/lib/api-client';
import { iamApi, type PermissionRecord } from '@/lib/iam-api';

export function RolesMatrixPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('iam.roles.manage');

  const rolesQuery = useQuery({ queryKey: ['iam', 'roles'], queryFn: iamApi.listRoles });
  const permsQuery = useQuery({
    queryKey: ['iam', 'permissions'],
    queryFn: iamApi.listPermissions,
  });

  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedRole = useMemo(
    () => (rolesQuery.data ?? []).find((r) => r.id === selectedRoleId) ?? rolesQuery.data?.[0],
    [rolesQuery.data, selectedRoleId],
  );

  useEffect(() => {
    if (selectedRole) {
      setSelectedRoleId(selectedRole.id);
      setSelectedPerms(new Set(selectedRole.permissionCodes));
    }
  }, [selectedRole]);

  const groupedByResource = useMemo(() => {
    const map = new Map<string, { module: string; resource: string; perms: PermissionRecord[] }>();
    for (const p of permsQuery.data ?? []) {
      const key = `${p.module}.${p.resource}`;
      const existing = map.get(key) ?? { module: p.module, resource: p.resource, perms: [] };
      existing.perms.push(p);
      map.set(key, existing);
    }
    return Array.from(map.values());
  }, [permsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!selectedRole) throw new Error('No role selected');
      return iamApi.updateRolePermissions(selectedRole.id, {
        permissionCodes: Array.from(selectedPerms),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: 'ok', text: 'Role permissions updated and recorded in audit log.' });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'roles'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.userMessage : 'Failed to update permissions.',
      });
    },
  });

  const togglePermission = (code: string) => {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Role Permission Matrix
          </h1>
          <p className="text-sm text-slate-500">
            Configure permissions across all 20 Tier 1 modules. Guardrails protect Auditor read-only
            and Super Admin separation of duties.
          </p>
        </div>
        {canManage && selectedRole ? (
          <Button size="sm" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            <Save className="h-4 w-4" />
            Save Matrix
          </Button>
        ) : null}
      </div>

      {feedback ? (
        <div
          className={`rounded-md border px-3 py-2 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {(rolesQuery.data ?? []).map((role) => (
          <Button
            key={role.id}
            size="sm"
            variant={selectedRole?.id === role.id ? 'default' : 'outline'}
            onClick={() => {
              setSelectedRoleId(role.id);
              setFeedback(null);
            }}
          >
            {role.name}
          </Button>
        ))}
      </div>

      {selectedRole ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
          <span className="font-semibold text-slate-900">{selectedRole.name}</span>
          <span className="text-slate-500">{selectedRole.description}</span>
          {selectedRole.mfaRequired ? <StatusBadge status="warning" label="MFA Required" /> : null}
          {selectedRole.isReadOnly ? <StatusBadge status="info" label="Read-Only Auditor" /> : null}
          {selectedRole.hasFinancePostingPermissions ? (
            <StatusBadge status="danger" label="Finance Posting (Dual-Admin)" />
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2.5">Module / Resource</th>
              {PERMISSION_ACTIONS.map((action) => (
                <th key={action} className="px-2 py-2.5 text-center">
                  {action.replace('_', ' ')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {groupedByResource.map((group) => {
              const byAction = new Map(group.perms.map((p) => [p.action, p]));
              return (
                <tr key={`${group.module}.${group.resource}`} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800">
                    <span className="text-slate-400">{group.module}.</span>
                    {group.resource}
                  </td>
                  {PERMISSION_ACTIONS.map((action) => {
                    const perm = byAction.get(action);
                    if (!perm) {
                      return (
                        <td key={action} className="px-2 py-2 text-center text-slate-300">
                          ·
                        </td>
                      );
                    }
                    const checked = selectedPerms.has(perm.code);
                    return (
                      <td key={action} className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={perm.code}
                          checked={checked}
                          disabled={!canManage}
                          onChange={() => togglePermission(perm.code)}
                          className="h-4 w-4 accent-slate-900"
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
