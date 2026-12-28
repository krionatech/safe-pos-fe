import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
export function Banner({ tone, children }: { tone: 'error' | 'warn'; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('mb-3 rounded-xl border px-3 py-2 text-[13px]', tone === 'error' ? 'border-[var(--pos-color-f5c2c7)] bg-[var(--pos-color-fff0f1)] text-danger' : 'border-[var(--pos-color-fde3a7)] bg-[var(--pos-color-fff8e6)] text-[var(--pos-color-92600a)]')}>
      {children}
    </div>
  );
}
