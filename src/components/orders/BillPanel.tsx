import { forwardRef } from 'react';
import { Button } from '@/components/ui/Button';
import { formatAmount } from '@/lib/format';
import { cn } from '@/lib/cn';
import type { OrderItem } from '@/types/api';

interface Props {
  lineCount: number; subtitle: string; lines: OrderItem[]; total: number; currency: string;
  loading: boolean; busy: boolean; canSend: boolean;
  onClear: () => void; onSend: () => void; onPrint: () => void; onPrintAgain: () => void; printAgainAvailable: boolean; onPay: () => void; onAdjustLine: (line: OrderItem, delta: number) => void;
}

const GRID = 'grid grid-cols-[minmax(0,1fr)_82px_68px] items-center gap-2 px-3';

const SLIM = '!h-7 !min-h-0 !py-0 !px-3 !text-[11.5px] !font-medium !rounded-[8px]';

const SCROLL =
  'h-[200px] overflow-y-auto overscroll-contain ' +
  '[scrollbar-width:thin] [scrollbar-color:var(--pos-color-cfe3da)_transparent] ' +
  '[&::-webkit-scrollbar]:w-[3px] ' +
  '[&::-webkit-scrollbar-track]:bg-transparent ' +
  '[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--pos-color-cfe3da)]';

export const BillPanel = forwardRef<HTMLElement, Props>(function BillPanel(p, ref) {
  const hasLines = p.lines.length > 0;
  return (
    <aside ref={ref} className="sticky top-[70px] overflow-hidden rounded-[12px] border border-line bg-white mob:static">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold">
            Bill <span className="font-normal text-mute">({p.lineCount})</span>
          </h2>
          <small className="block truncate text-[10.5px] text-mute">{p.subtitle}</small>
        </div>
        <button
          type="button"
          onClick={p.onClear}
          disabled={!hasLines || p.busy}
          className="rounded-[6px] px-2 py-[2px] text-[11px] font-medium text-danger hover:bg-[var(--pos-color-fff0f1)] disabled:cursor-default disabled:opacity-35"
        >
          Clear
        </button>
      </div>
      <div className={cn(GRID, 'py-[5px] text-[10px] font-medium tracking-[.05em] text-mute')}>
        <span>ITEM</span><span className="text-center">QUANTITY</span><span className="text-right">AMOUNT</span>
      </div>
      <div className={SCROLL}>
        {hasLines ? p.lines.map((l) => (
          <div key={l.id} className={cn(GRID, 'py-[6px]')}>
            <div className="min-w-0">
              <span className="block truncate text-[12px] font-medium leading-tight">{l.name}</span>
              <small className={cn('text-[10.5px] leading-tight', l.sent_qty === l.quantity ? 'text-g' : 'text-mute')}>
                {formatAmount(l.unit_price, p.currency)} each{l.sent_qty ? ` · ${l.sent_qty} sent` : ''}
              </small>
            </div>
            <div className="flex items-center justify-center gap-1 rounded-lg border border-line bg-bg/70 p-0.5">
              <button type="button" aria-label={`Decrease ${l.name}`} disabled={p.busy || l.menu_item_id == null || l.quantity <= l.sent_qty} onClick={() => p.onAdjustLine(l, -1)} className="grid h-6 w-6 place-items-center rounded-md bg-white text-[15px] font-semibold text-ink shadow-sm transition hover:bg-[var(--pos-color-fff0f1)] hover:text-danger disabled:cursor-not-allowed disabled:opacity-35">−</button>
              <span className="min-w-[18px] text-center text-[11px] font-bold tabular-nums text-ink">{l.quantity}</span>
              <button type="button" aria-label={`Increase ${l.name}`} disabled={p.busy || l.menu_item_id == null} onClick={() => p.onAdjustLine(l, 1)} className="grid h-6 w-6 place-items-center rounded-md bg-white text-[15px] font-semibold text-g shadow-sm transition hover:bg-[var(--pos-color-edf8f2)] disabled:cursor-not-allowed disabled:opacity-35">+</button>
            </div>
            <div className="text-right text-[12px] font-semibold tabular-nums">{formatAmount(l.unit_price * l.quantity, p.currency)}</div>
          </div>
        )) : (
          <div className="flex h-full items-center justify-center px-5 text-center text-[11.5px] text-mute">
            {p.loading ? 'Loading bill…' : 'This bill is empty. Tap any dish to add it.'}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-line px-3 py-2">
        <span className="text-[12px] text-mute">Total</span>
        <b className="text-[15px] font-semibold text-g">{formatAmount(p.total, p.currency)}</b>
      </div>
      <div className="grid grid-cols-2 gap-[6px] px-3 pb-3 mob:pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
        <Button variant="primary" className={cn('col-span-2', SLIM)} onClick={p.onSend} disabled={!p.canSend || p.busy}>Send to kitchen</Button>
        <Button className={SLIM} onClick={p.onPrint} disabled={!hasLines || p.busy}>Print bill</Button>
        <Button variant="dark" className={SLIM} onClick={p.onPay} disabled={!hasLines || p.busy}>Take payment</Button>
        {p.printAgainAvailable && <Button className={cn('col-span-2', SLIM)} onClick={p.onPrintAgain} disabled={p.busy}>Print again</Button>}
      </div>
    </aside>
  );
});