import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const statusBadgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize',
  {
    variants: {
      tone: {
        success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        warning: 'border-amber-200 bg-amber-50 text-amber-800',
        danger: 'border-red-200 bg-red-50 text-red-800',
        info: 'border-sky-200 bg-sky-50 text-sky-800',
        neutral: 'border-slate-200 bg-slate-100 text-slate-700',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
);

type StatusTone = NonNullable<VariantProps<typeof statusBadgeVariants>['tone']>;

const STATUS_TONE_MAP: Record<string, StatusTone> = {
  ok: 'success',
  healthy: 'success',
  approved: 'success',
  posted: 'success',
  paid: 'success',
  active: 'success',
  open: 'info',
  draft: 'neutral',
  pending: 'warning',
  degraded: 'warning',
  partial: 'warning',
  error: 'danger',
  failed: 'danger',
  rejected: 'danger',
  void: 'danger',
  closed: 'neutral',
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: StatusTone;
  className?: string;
}

export function StatusBadge({ status, label, tone, className }: StatusBadgeProps) {
  const resolvedTone = tone ?? STATUS_TONE_MAP[status.toLowerCase()] ?? 'neutral';
  return (
    <span className={cn(statusBadgeVariants({ tone: resolvedTone }), className)}>
      {label ?? status}
    </span>
  );
}
