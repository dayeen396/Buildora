import { parseDecimalString, roundMoney } from '@buildora/shared';
import * as React from 'react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface MoneyInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type'
> {
  /** Canonical decimal string (e.g. "1250.50"). Never a JS number. */
  value: string;
  /** Emits decimal strings only. Never converts to JS number. */
  onChange: (value: string) => void;
  currency?: string;
  allowNegative?: boolean;
}

function sanitizeMoneyDraft(raw: string, allowNegative: boolean): string {
  const cleaned = raw.replaceAll(',', '').trim();
  if (cleaned === '') return '';

  let result = '';
  let seenDot = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '-' && i === 0 && allowNegative) {
      result += ch;
    } else if (ch && ch >= '0' && ch <= '9') {
      result += ch;
    } else if (ch === '.' && !seenDot) {
      seenDot = true;
      result += ch;
    }
  }

  return result;
}

/**
 * String-only monetary input. Never converts user input to IEEE-754 numbers.
 * Normalizes and rounds half-up to 2 decimals on blur using `@buildora/shared`.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  (
    {
      value,
      onChange,
      onBlur,
      currency = 'BDT',
      allowNegative = false,
      className,
      placeholder = '0.00',
      ...rest
    },
    ref,
  ) => {
    const handleChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
      const next = sanitizeMoneyDraft(event.target.value, allowNegative);
      onChange(next);
    };

    const handleBlur = (event: React.FocusEvent<HTMLInputElement>): void => {
      const trimmed = value.trim();
      if (trimmed !== '' && trimmed !== '-' && trimmed !== '.' && trimmed !== '-.') {
        try {
          const parsed = parseDecimalString(trimmed, { allowNegative });
          const rounded = roundMoney(parsed);
          if (rounded !== value) {
            onChange(rounded);
          }
        } catch {
          // Leave draft unchanged so form validation can surface the error
        }
      }
      onBlur?.(event);
    };

    return (
      <div className="relative flex items-center">
        {currency ? (
          <span className="pointer-events-none absolute left-3 select-none text-xs font-medium text-slate-500">
            {currency}
          </span>
        ) : null}
        <Input
          ref={ref}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={cn('text-right font-mono tabular-nums', currency ? 'pl-12' : '', className)}
          {...rest}
        />
      </div>
    );
  },
);

MoneyInput.displayName = 'MoneyInput';
