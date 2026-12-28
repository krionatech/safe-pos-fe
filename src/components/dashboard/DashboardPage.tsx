'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/client';
import { queryKeys } from '@/lib/queryKeys';
import { useAuth } from '@/hooks/useAuth';
import { formatAmount } from '@/lib/format';
import { ManagementIcon } from '@/components/management/ManagementIcon';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

type Method = 'cash' | 'card' | 'upi';
const METHODS: { id: Method; label: string; color: string; soft: string; icon: string }[] = [
  { id: 'cash', label: 'Cash', color: 'var(--pos-color-159866)', soft: 'bg-[var(--pos-color-f4fcf8)]', icon: '₹' },
  { id: 'card', label: 'Card', color: 'var(--pos-color-3979d8)', soft: 'bg-[var(--pos-color-eff6ff)]', icon: '▣' },
  { id: 'upi', label: 'UPI', color: 'var(--pos-color-8b5bd6)', soft: 'bg-[var(--pos-color-f5f0ff)]', icon: '⌁' }
];

function money(value: number, currency: string) {
  return formatAmount(Number.isFinite(Number(value)) ? Number(value) : 0, currency);
}

export function DashboardPage() {
  const { restaurant, user } = useAuth();
  const summary = useQuery({
    queryKey: queryKeys.dashboardSummary,
    queryFn: api.orders.summary,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
    staleTime: 0,
  });

  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  }).format(new Date());

  if (summary.isLoading) {
    return <div className="flex min-h-[55vh] items-center justify-center"><Spinner label="Loading dashboard..." /></div>;
  }

  if (summary.isError || !summary.data) {
    return (
      <main className="space-y-4">
        <div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-g">Restaurant overview</p><h1 className="mt-1 text-2xl font-bold text-ink">Dashboard</h1></div>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">Unable to load sales right now. Your orders are safe.</div>
        <Button onClick={() => summary.refetch()}>Try again</Button>
      </main>
    );
  }

  const data = summary.data;
  const sales = data.payment_sales ?? { cash: 0, card: 0, upi: 0 };
  const counts = data.payment_counts ?? { cash: 0, card: 0, upi: 0 };
  const total = Number(data.sales_today || 0);
  const paidBills = Number(data.orders_paid_today || 0);
  const average = paidBills ? total / paidBills : 0;
  const percentage = (amount: number) => total > 0 ? Math.max(0, Math.min(100, amount / total * 100)) : 0;

  return (
    <main className="mx-auto w-full max-w-[1500px] space-y-5 pb-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-g">Restaurant overview</p>
          <h1 className="mt-1 text-[25px] font-extrabold tracking-tight text-ink mob:text-[22px]">Dashboard</h1>
          <p className="mt-1 text-[12px] text-mute">A clear view of today&apos;s sales and restaurant activity.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-line bg-white px-3 py-2 text-[11px] font-semibold text-ink">{dateLabel}</span>
          <button type="button" onClick={() => summary.refetch()} disabled={summary.isFetching} className="inline-flex h-9 items-center gap-2 rounded-xl bg-g px-3 text-[11px] font-bold text-white shadow-sm transition hover:brightness-95 disabled:opacity-60">
            <ManagementIcon name="arrow" size={13} className={summary.isFetching ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl bg-gradient-to-br from-[var(--pos-color-0b6244)] to-[var(--pos-color-159866)] p-4 text-white shadow-[0_10px_24px_rgba(11,98,68,.14)] sm:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-white/75">Total collected today</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-lg">₹</span></div>
          <p className="mt-4 text-[27px] font-extrabold tracking-tight">{money(total, restaurant.currency)}</p>
          <p className="mt-1 text-[10px] text-white/70">From successfully paid bills</p>
        </article>
        <article className="rounded-2xl border border-line bg-white p-4 shadow-[0_2px_12px_rgba(16,35,27,.035)]">
          <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-mute">Paid bills</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--pos-color-eff6ff)] text-[var(--pos-color-0369a1)]"><ManagementIcon name="users" size={17} /></span></div>
          <p className="mt-4 text-[25px] font-extrabold tracking-tight text-ink">{paidBills}</p><p className="mt-1 text-[10px] text-mute">Completed payments today</p>
        </article>
        <article className="rounded-2xl border border-line bg-white p-4 shadow-[0_2px_12px_rgba(16,35,27,.035)]">
          <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-mute">Average bill</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--pos-color-f5f0ff)] text-[var(--pos-color-6d28d9)]"><ManagementIcon name="tags" size={17} /></span></div>
          <p className="mt-4 text-[25px] font-extrabold tracking-tight text-ink">{money(average, restaurant.currency)}</p><p className="mt-1 text-[10px] text-mute">Average per paid bill</p>
        </article>
        <article className="rounded-2xl border border-line bg-white p-4 shadow-[0_2px_12px_rgba(16,35,27,.035)]">
          <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-mute">Open orders</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--pos-color-fff8e9)] text-[var(--pos-color-92600a)]"><ManagementIcon name="table" size={17} /></span></div>
          <p className="mt-4 text-[25px] font-extrabold tracking-tight text-ink">{data.open_tables}</p><p className="mt-1 text-[10px] text-mute">Bills currently in progress</p>
        </article>
      </section>

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,.75fr)]">
        <article className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_12px_rgba(16,35,27,.035)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4">
            <div><h2 className="text-[15px] font-bold text-ink">Sales by payment method</h2><p className="mt-1 text-[11px] text-mute">Today's collected amount, split by how customers paid</p></div>
            <span className="rounded-full bg-[var(--pos-color-edf8f2)] px-3 py-1 text-[10px] font-bold text-[var(--pos-color-128252)]">Today · Live</span>
          </div>
          <div className="p-4">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-bg" aria-label="Payment collection distribution">
              {METHODS.map((method) => <span key={method.id} style={{ width: `${percentage(Number(sales[method.id] || 0))}%`, backgroundColor: method.color }} />)}
            </div>
            <div className="mt-5 grid gap-3 md:grid-cols-3">
              {METHODS.map((method) => (
                <div key={method.id} className="rounded-xl border border-line p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[12px] font-bold text-ink"><span className={`grid h-8 w-8 place-items-center rounded-lg ${method.soft}`} style={{ color: method.color }}>{method.icon}</span>{method.label}</span>
                    <span className="text-[10px] font-semibold text-mute">{counts[method.id] || 0} bills</span>
                  </div>
                  <p className="mt-3 text-[20px] font-extrabold tracking-tight text-ink">{money(Number(sales[method.id] || 0), restaurant.currency)}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full" style={{ width: `${percentage(Number(sales[method.id] || 0))}%`, backgroundColor: method.color }} /></div>
                  <p className="mt-1.5 text-[10px] text-mute">{percentage(Number(sales[method.id] || 0)).toFixed(1)}% of collected sales</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--pos-color-f4fcf8)] px-4 py-3"><span className="text-[12px] font-semibold text-g">Total collected</span><strong className="text-[18px] font-extrabold text-g">{money(total, restaurant.currency)}</strong></div>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-white p-4 shadow-[0_2px_12px_rgba(16,35,27,.035)]">
          <div><h2 className="text-[15px] font-bold text-ink">Live restaurant activity</h2><p className="mt-1 text-[11px] text-mute">Current workload at your outlet</p></div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-[var(--pos-color-fff8e9)] p-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[var(--pos-color-92600a)]"><ManagementIcon name="table" size={17} /></span><span><b className="block text-[12px] text-ink">Open orders</b><small className="text-[10px] text-mute">Awaiting payment</small></span></div><strong className="text-xl text-[var(--pos-color-92600a)]">{data.open_tables}</strong></div>
            <div className="flex items-center justify-between rounded-xl bg-[var(--pos-color-f5f0ff)] p-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[var(--pos-color-6d28d9)]"><ManagementIcon name="utensils" size={17} /></span><span><b className="block text-[12px] text-ink">Kitchen tickets</b><small className="text-[10px] text-mute">New, cooking or ready</small></span></div><strong className="text-xl text-[var(--pos-color-6d28d9)]">{data.tickets_in_kitchen}</strong></div>
            <div className="flex items-center justify-between rounded-xl bg-[var(--pos-color-eff6ff)] p-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[var(--pos-color-0369a1)]"><ManagementIcon name="users" size={17} /></span><span><b className="block text-[12px] text-ink">Paid bills</b><small className="text-[10px] text-mute">Completed today</small></span></div><strong className="text-xl text-[var(--pos-color-0369a1)]">{paidBills}</strong></div>
          </div>
          <p className="mt-4 rounded-lg bg-bg px-3 py-2 text-[10px] leading-relaxed text-mute">
            {user.role === 'owner'
              ? 'Restaurant-wide summary for your outlet.'
              : 'Current restaurant activity summary.'}
            Data updates when you refresh the dashboard.
          </p>
        </article>
      </section>
    </main>
  );
}
