import { cn } from '@/lib/cn';
import { tableLabel } from '@/lib/format';
import type { KitchenTicket } from '@/types/api';

export type TicketView = KitchenTicket & {
  timer: string;
  late: boolean;
  action: string;
};

// All status colors live here
const STATUS = {
  new: {
    label: 'New',
    badge: 'bg-orange-50 text-orange-700',
    button: 'bg-orange-600 hover:bg-orange-700',
  },
  cooking: {
    label: 'Cooking',
    badge: 'bg-blue-50 text-blue-700',
    button: 'bg-blue-600 hover:bg-blue-700',
  },
  ready: {
    label: 'Ready',
    badge: 'bg-green-50 text-green-700',
    button: 'bg-green-600 hover:bg-green-700',
  },
  done: {
    label: 'Completed',
    badge: 'bg-gray-100 text-gray-600',
    button: 'bg-gray-400',
  },
} as const;

export function TicketCard({
  ticket,
  pending,
  onAdvance,
}: {
  ticket: TicketView;
  pending: boolean;
  onAdvance: () => void;
}) {
  const status = STATUS[ticket.status as keyof typeof STATUS] ?? STATUS.new;
  const items = ticket.items ?? [];

  return (
    <article className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <header>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-2xl font-bold text-g">
            {tableLabel(ticket.table?.name ?? `#${ticket.order_id}`)}
          </h3>
          <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', status.badge)}>
            {status.label}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between text-sm">
          <span className="text-gray-500">Order #{ticket.order_id}</span>
          <span
            className={cn(
              'font-semibold tabular-nums',
              ticket.late ? 'text-red-600' : 'text-gray-500'
            )}
            suppressHydrationWarning
          >
            {ticket.timer}
          </span>
        </div>
      </header>

      <ul className="my-4 flex-1 divide-y divide-gray-100 border-t border-gray-100">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3 py-3 text-base text-gray-900">
            <span className="min-w-8 font-bold tabular-nums">{item.quantity}×</span>
            <span className="font-medium">{item.name}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        disabled={pending || ticket.status === 'done'}
        onClick={onAdvance}
        className={cn(
          'w-full rounded-xl py-3 text-sm font-semibold text-white transition-colors',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-500',
          'disabled:cursor-not-allowed disabled:opacity-50',
          status.button
        )}
      >
        {pending ? 'Updating...' : ticket.action}
      </button>
    </article>
  );
}