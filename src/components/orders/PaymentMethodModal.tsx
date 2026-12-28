'use client';

import type { PaymentMethod } from '@/types/api';
import { formatAmount } from '@/lib/format';
import { Button } from '@/components/ui/Button';

interface Props {
  total: number;
  currency: string;
  value: PaymentMethod | null;
  busy?: boolean;
  onChange: (method: PaymentMethod) => void;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

const METHODS: { id: PaymentMethod; title: string; description: string; icon: string }[] = [
  { id: 'cash', title: 'Cash', description: 'Customer pays with cash', icon: '💵' },
  { id: 'upi', title: 'UPI', description: 'PhonePe, Google Pay, Paytm, etc.', icon: '📱' },
  { id: 'card', title: 'Card', description: 'Credit or debit card', icon: '💳' }
];

export function PaymentMethodModal({
  total, currency, value, busy = false, onChange, onClose, onConfirm
}: Props) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[rgba(8,28,20,.68)] p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section className="w-full max-w-[420px] rounded-2xl border border-line bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[.16em] text-g">PAYMENT</p>
            <h2 id="payment-modal-title" className="mt-1 text-[20px] font-bold text-ink">Select payment mode</h2>
            <p className="mt-1 text-[12px] text-mute">Choose how the customer paid.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close payment dialog" className="grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-bg disabled:opacity-40">✕</button>
        </div>
        <div className="mt-5 rounded-xl bg-[var(--pos-color-f4faf7)] px-4 py-3">
          <p className="text-[11px] font-medium text-mute">Amount to collect</p>
          <p className="mt-1 text-[28px] font-bold tracking-tight text-g">{formatAmount(total, currency)}</p>
        </div>

        <div className="mt-4 grid gap-2">
          {METHODS.map((method) => {
            const active = value === method.id;
            return (
              <button
                key={method.id}
                type="button"
                onClick={() => onChange(method.id)}
                aria-pressed={active}
                className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-g bg-[var(--pos-color-f0faf5)] ring-2 ring-[var(--pos-color-17b97c)]/15'
                    : 'border-line bg-white hover:border-gb hover:bg-bg'
                }`}
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--pos-color-f3f6f4)] text-[22px]">{method.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-ink">{method.title}</span>
                  <span className="mt-0.5 block text-[11px] text-mute">{method.description}</span>
                </span>
                <span className={`grid h-5 w-5 place-items-center rounded-full border ${active ? 'border-g bg-g text-white' : 'border-[var(--pos-color-cbd5d0)] bg-white'}`}>
                  {active ? <span className="text-[11px]">✓</span> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={onConfirm} disabled={busy || !value}>
            {busy ? 'Processing…' : value ? `Confirm ${formatAmount(total, currency)}` : 'Select a payment mode'}
          </Button>
        </div>
        <p className="mt-3 text-center text-[10px] text-mute">Payment method will be saved with this bill.</p>
      </section>
    </div>
  );
}
