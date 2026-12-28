'use client';
import { TablePicker } from '@/components/orders/TablePicker';
import { CategoryChips } from '@/components/orders/CategoryChips';
import { MenuSections } from '@/components/orders/MenuSections';
import { BillPanel } from '@/components/orders/BillPanel';
import { MobileBillBar } from '@/components/orders/MobileBillBar';
import { SetupNotice } from '@/components/orders/SetupNotice';
import { useOrdersScreen } from '@/hooks/useOrdersScreen';
import { useScrollTo } from '@/hooks/useScrollTo';
import { useAuth } from '@/hooks/useAuth';
import { useState } from 'react';
import { PaymentMethodModal } from '@/components/orders/PaymentMethodModal';
import type { PaymentMethod } from '@/types/api';
import type { OrdersInitialData } from '@/lib/server/loaders';
import { useOfflineSync } from '@/hooks/useOfflineSync';

/** Composition only: all state and logic lives in useOrdersScreen / useBill. */
export function OrdersScreen({ initial }: { initial: OrdersInitialData }) {
  const s = useOrdersScreen(initial);
  const offline = useOfflineSync();
  const { user } = useAuth();
  const { ref: billRef, scroll: scrollToBill } = useScrollTo<HTMLElement>();
  const b = s.bill;
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);

  if (!s.hasTables || !s.hasMenu) return <SetupNotice hasTables={s.hasTables} hasMenu={s.hasMenu} canManage={user.role === 'owner'} />;
  return (
    <>
      <div role="status" aria-live="polite" className={`mb-3 flex items-center justify-between gap-2 px-1 text-[11px] font-medium ${!offline.online ? 'text-amber-700' : offline.syncError ? 'text-amber-700' : 'text-mute'}`}>
        <span className="inline-flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${!offline.online ? 'bg-amber-500' : offline.syncError ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {!offline.online ? 'Offline – saved on this device' : offline.syncError ? 'Action needed' : offline.syncing ? 'Syncing…' : 'Online'}
        </span>
        {offline.pendingCount > 0 && offline.online && (
          <button type="button" onClick={() => void offline.syncNow(true)} disabled={offline.syncing} className="underline underline-offset-2 disabled:opacity-50">
            {offline.syncError ? 'Retry' : 'Sync'}
          </button>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_310px] items-start gap-[18px] tab:grid-cols-[minmax(0,1fr)_290px] mob:grid-cols-[minmax(0,1fr)]">
        <div>
          <TablePicker tables={s.tables} selectedId={s.selectedTableId} onSelect={s.selectTable} />
          <CategoryChips chips={s.chips} active={s.filter} onChange={s.setFilter} />
          <MenuSections sections={s.sections} inBillIds={new Set(b.lines.map((line) => line.menu_item_id).filter((id): id is number => id != null))} currency={s.currency} onChange={b.adjust} />
        </div>
        <BillPanel
          ref={billRef}
          lineCount={b.lineCount} subtitle={b.subtitle} lines={b.lines} total={b.total} currency={s.currency}
          loading={b.isLoading} busy={b.busy} canSend={b.pending > 0}
          onClear={b.clear} onSend={b.send} onPrint={b.print} onPrintAgain={b.retryPrint} printAgainAvailable={b.printRetryAvailable} onPay={() => { setPaymentMethod(null); setPaymentOpen(true); }} onAdjustLine={b.adjustLine}
        />
      </div>
      {paymentOpen && (
        <PaymentMethodModal
          total={b.total}
          currency={s.currency}
          value={paymentMethod}
          busy={b.busy}
          onChange={setPaymentMethod}
          onClose={() => setPaymentOpen(false)}
          onConfirm={async () => {
            if (!paymentMethod) return;
            try {
              await b.pay(paymentMethod);
              setPaymentOpen(false);
              setPaymentMethod(null);
            } catch {
              // Keep the dialog open so the user can retry after an error.
            }
          }}
        />
      )}
      <MobileBillBar label={b.label} count={b.count} total={b.total} currency={s.currency} onClick={scrollToBill} />
    </>
  );
}
