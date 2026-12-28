import type { MenuItem } from '@/types/api';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';

interface Props {
  dish: MenuItem;
  currency: string;
  inBill: boolean;
  onAdd: () => void;
}

export function DishCard({ dish, currency, inBill, onAdd }: Props) {
  const soldOut = !dish.is_available;
  return (
    <button
      type="button"
      disabled={soldOut}
      onClick={onAdd}
      aria-label={`Add ${dish.name} to bill`}
      className={cn(
        'flex min-w-0 min-h-[66px] select-none flex-col justify-between gap-2 rounded-xl border bg-white px-3 py-2.5 text-left transition duration-150 active:scale-[.985]',
        inBill ? 'border-gb bg-[var(--pos-color-f4fcf8)]' : 'border-line hover:border-gb hover:shadow-sm',
        soldOut && 'cursor-not-allowed opacity-50'
      )}
    >
      <span className="line-clamp-2 min-h-[30px] text-[12px] font-semibold leading-[1.3] text-ink">{dish.name}</span>
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span title={dish.is_veg ? 'Veg' : 'Non-veg'} className={cn('grid h-[11px] w-[11px] shrink-0 place-items-center rounded-[2px] border-[1.5px]', dish.is_veg ? 'border-g' : 'border-danger')}>
            <span className={cn('h-[4px] w-[4px] rounded-full', dish.is_veg ? 'bg-g' : 'bg-danger')} />
          </span>
          <b className="truncate text-[12.5px] font-bold text-ink">{formatPrice(dish.price, currency)}</b>
        </span>
        {soldOut ? <span className="text-[10px] font-semibold text-danger">Sold out</span> : inBill ? <span className="rounded-full bg-white px-2 py-1 text-[9px] font-semibold text-g">In bill</span> : <span className="text-[10px] font-semibold text-g">Add item</span>}
      </span>
    </button>
  );
}
