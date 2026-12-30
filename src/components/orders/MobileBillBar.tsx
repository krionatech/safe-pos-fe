import { formatAmount } from '@/lib/format';

interface Props { label: string; count: number; total: number; currency: string; onClick: () => void }

export function MobileBillBar({ label, count, total, currency, onClick }: Props) {
  const amount = formatAmount(total, currency);
  const items = `${count} ${count === 1 ? 'item' : 'items'}`;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View bill, ${label}, ${items}, ${amount}`}
      className="fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] right-0 z-[15] hidden min-w-[200px] max-w-[70vw] items-center gap-3 rounded-l-full border-y border-l border-white/30 bg-g bg-gradient-to-br from-white/25 via-transparent to-black/20 py-[6px] pl-[6px] pr-3 text-left text-white shadow-[-6px_10px_28px_rgba(0,0,0,.28)] transition-transform duration-150 active:translate-x-1 active:scale-[.97] mob:flex"
    >
      {/* White icon circle with item count */}
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-g shadow-md">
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
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-neutral-900 px-1 text-[10px] font-extrabold text-white">
          {count}
        </span>
      </span>

      {/* Table and total */}
      <span className="flex-1 leading-tight">
        <span className="block whitespace-nowrap text-[10px] font-bold uppercase tracking-wider opacity-85">
          {label} · View bill
        </span>
        <b className="block whitespace-nowrap text-[20px] font-extrabold tabular-nums">{amount}</b>
      </span>

      {/* Arrow */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5 shrink-0 opacity-90"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m9 6 6 6-6 6" />
      </svg>
    </button>
  );
}