import {
  Activity,
  Building2,
  FileSearch,
  FolderKey,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { StatusBadge } from '@/components/base/StatusBadge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

export interface NavItemConfig {
  to: string;
  label: string;
  icon: typeof Activity;
  requiredPermission?: string;
}

export const APP_NAV_ITEMS: readonly NavItemConfig[] = [
  { to: '/', label: 'Overview', icon: Activity },
  {
    to: '/iam/users',
    label: 'Users & Approvals',
    icon: Users,
    requiredPermission: 'iam.users.view',
  },
  {
    to: '/iam/roles',
    label: 'Roles & Matrix',
    icon: Shield,
    requiredPermission: 'iam.roles.view',
  },
  {
    to: '/iam/access',
    label: 'Project & Branch Access',
    icon: FolderKey,
    requiredPermission: 'iam.access.view',
  },
  {
    to: '/iam/audit-logs',
    label: 'Audit Logs',
    icon: FileSearch,
    requiredPermission: 'iam.audit_logs.view',
  },
  { to: '/security', label: 'Sessions & MFA', icon: ShieldCheck },
];

export function AppShell() {
  const navigate = useNavigate();
  const { session, hasPermission, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNavItems = APP_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission),
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Toggle navigation"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <div className="flex items-center gap-2 font-semibold tracking-tight text-slate-900">
            <Building2 className="h-5 w-5 text-slate-900" />
            <span>Buildora ERP</span>
          </div>
        </div>

        {session ? (
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="text-xs font-medium text-slate-900">{session.user.fullName}</div>
              <div className="flex items-center justify-end gap-1">
                {session.user.roles.map((r) => (
                  <StatusBadge key={r.id} status="active" label={r.name} tone="info" />
                ))}
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        ) : null}
      </header>

      <div className="mx-auto flex max-w-7xl">
        <aside
          className={cn(
            'fixed inset-y-14 left-0 z-20 w-64 border-r border-slate-200 bg-white p-4 transition-transform lg:static lg:block lg:translate-x-0',
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <nav aria-label="Primary navigation" className="space-y-1">
            {visibleNavItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
