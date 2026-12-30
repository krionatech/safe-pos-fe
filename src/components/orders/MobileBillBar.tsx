import { useState } from 'react';
import { formatAmount } from '@/lib/format';

interface Props { label: string; count: number; total: number; currency: string; onClick: () => void }

const wrap = 'fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-[15] hidden mob:flex';

function BillIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z" />
      <path d="M9 8h6M9 12h6" />
    </svg>
  );
}

function CountBadge({ count }: { count: number }) {
  return (
    <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-neutral-900 px-1 text-[10px] font-extrabold text-white">
      {count}
    </span>
  );
}

export function MobileBillBar({ label, count, total, currency, onClick }: Props) {
  const [open, setOpen] = useState(true);
  const amount = formatAmount(total, currency);

  // Closed: only a round icon
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Show bill bar, ${count} items`}
        className={`${wrap} right-3 h-14 w-14 items-center justify-center rounded-full bg-g text-white shadow-[0_10px_24px_rgba(0,0,0,.28)] active:scale-95`}
      >
        <BillIcon />
        <CountBadge count={count} />
      </button>
    );
  }

  // Open: full bar
  return (
    <div className={`${wrap} right-0 max-w-[75vw] items-center rounded-l-full bg-g bg-gradient-to-br from-white/25 via-transparent to-black/20 text-white shadow-[-6px_10px_28px_rgba(0,0,0,.28)]`}>
      <button
        type="button"
        onClick={onClick}
        aria-label={`View bill, ${label}, ${count} items, ${amount}`}
        className="flex items-center gap-3 rounded-l-full py-[6px] pl-[6px] pr-2 text-left active:scale-[.97]"
      >
        <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-g shadow-md">
          <BillIcon />
          <CountBadge count={count} />
        </span>
        <span className="leading-tight">
          <span className="block whitespace-nowrap text-[10px] font-bold uppercase tracking-wider opacity-85">
            {label} · View bill
          </span>
          <b className="block whitespace-nowrap text-[20px] font-extrabold tabular-nums">{amount}</b>
        </span>
      </button>

      {/* > closes the bar */}
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Hide bill bar"
        className="grid w-11 place-items-center self-stretch border-l border-white/30 active:bg-black/10"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}