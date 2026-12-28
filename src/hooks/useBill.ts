import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/client';
import { queries } from '@/lib/queries';
import { queryKeys } from '@/lib/queryKeys';
import { applyDelta, countItems, pendingItems } from '@/lib/bill';
import { AppError, normalizeError } from '@/lib/errors';
import { formatAmount, tableLabel } from '@/lib/format';
import { useToast } from '@/hooks/useToast';
import { useAuth } from '@/hooks/useAuth';
import { deleteDraftIfClientOrderId, getDraft, makeClientId, nextActionTime, saveDraft, saveDraftAndEnqueue, type OfflineAction, type OfflineDraft } from '@/lib/offline/store';
import type { Bill, DiningTable, MenuItem, Order, OrderItem, PaymentMethod } from '@/types/api';

interface Args { table?: DiningTable; currency: string; initialOrder: Order | null; initialOrders?: Order[] }
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine;
const canQueue = (error: unknown) => {
  if (!isOnline()) return true;
  const e = normalizeError(error);
  return e.code === 'NETWORK' || e.code === 'TIMEOUT' || [500, 502, 503, 504].includes(e.status);
};
const newLocalOrder = (table: DiningTable): Order => ({
  id: -Date.now(), table_id: table.id, bill_no: -Date.now(), status: 'open',
  subtotal: 0, total: 0, payment_method: null, items: [], table: { id: table.id, name: table.name }
});
const localClear = (order: Order): Order => {
  const items = order.items.filter((item) => item.sent_qty > 0).map((item) => ({ ...item, quantity: item.sent_qty }));
  const total = Math.round(items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0) * 100) / 100;
  return { ...order, status: items.length ? 'open' : 'cancelled', items, subtotal: total, total };
};
const localSend = (order: Order): Order => ({
  ...order,
  items: order.items.map((item) => ({ ...item, sent_qty: item.quantity }))
});

/** Bill state is cached locally. Mutations become an ordered IndexedDB queue when the API is unreachable. */
export function useBill({ table, currency, initialOrder, initialOrders = [] }: Args) {
  const qc = useQueryClient();
  const toast = useToast();
  const { restaurant, user } = useAuth();
  const orderId = table?.open_order_id ?? null;
  const label = table ? tableLabel(table.name) : '';
  const [localDraft, setLocalDraft] = useState<OfflineDraft | null>(null);
  const draftRef = useRef<OfflineDraft | null>(null);
  const [hydratedTable, setHydratedTable] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const [printRetryBill, setPrintRetryBill] = useState<Bill | null>(null);

  const orderQuery = useQuery({
    ...queries.order(orderId ?? 0),
    enabled: orderId !== null,
    initialData: initialOrders.find((item) => item.id === orderId) ?? (initialOrder && initialOrder.id === orderId ? initialOrder : undefined)
  });
  const serverOrder = orderId !== null && orderQuery.data?.status === 'open' ? orderQuery.data : null;
  const serverOrderClosed = orderId !== null && !!orderQuery.data && orderQuery.data.status !== 'open' && orderQuery.isFetchedAfterMount && !orderQuery.isRefetchError;

  useEffect(() => {
    if (!table || hydratedTable !== table.id || !localDraft || !isOnline() || orderId === null || orderQuery.isFetching || orderQuery.isFetchedAfterMount) return;
    void orderQuery.refetch();
  }, [table?.id, hydratedTable, localDraft, orderId, orderQuery.isFetching, orderQuery.isFetchedAfterMount, orderQuery.refetch]);

  useEffect(() => {
    let cancelled = false;
    draftRef.current = null;
    setLocalDraft(null);
    setHydratedTable(null);
    if (!table) return;
    const restore = () => getDraft(restaurant.id, user.id, table.id).then((draft) => {
      if (cancelled) return;
      draftRef.current = draft;
      setLocalDraft(draft);
      if (draft) {
        qc.setQueryData<DiningTable[]>(queryKeys.tables, (old) => old?.map((item) => item.id === table.id ? {
          ...item,
          status: draft.order.status === 'open' && (draft.order.items.some((line) => line.quantity > 0) || draft.order.items.some((line) => line.sent_qty > 0)) ? 'occupied' : 'free',
          open_order_id: draft.order.status === 'open' && draft.order.items.some((line) => line.quantity > 0 || line.sent_qty > 0) && draft.order.id > 0 ? draft.order.id : null,
          item_count: draft.order.status === 'open' ? draft.order.items.reduce((sum, line) => sum + line.quantity, 0) : 0,
          total: draft.order.status === 'open' ? draft.order.total : 0
        } : item));
      }
      setHydratedTable(table.id);
    }).catch((error) => {
      console.error('Unable to restore offline bill:', error);
      if (!cancelled) setHydratedTable(table.id);
    });
    void restore();
    const onSynced = () => { void restore(); };
    window.addEventListener('pos-offline-synced', onSynced);
    return () => { cancelled = true; window.removeEventListener('pos-offline-synced', onSynced); };
  }, [restaurant.id, user.id, table?.id, qc]);

  useEffect(() => {
    const existingDraft = localDraft && localDraft.tableId === table?.id && localDraft.userId === user.id && localDraft.restaurantId === restaurant.id ? localDraft : null;
    if (!table || hydratedTable !== table.id || !serverOrder) return;
    if (existingDraft && (!isOnline() || existingDraft.syncPending || orderQuery.isRefetchError || !orderQuery.isFetchedAfterMount)) return;
    const clientOrderId = serverOrder.client_order_id || `server-${serverOrder.id}`;
    const draft: Omit<OfflineDraft, 'key' | 'updatedAt'> = {
      restaurantId: restaurant.id, userId: user.id, tableId: table.id, clientOrderId,
      order: serverOrder, syncPending: false
    };
    saveDraft(draft).then((saved) => {
      draftRef.current = saved;
      setLocalDraft(saved);
    }).catch((error) => console.error('Unable to cache current bill:', error));
  }, [restaurant.id, user.id, table?.id, hydratedTable, serverOrder, localDraft, orderQuery.isRefetchError, orderQuery.isFetchedAfterMount]);

  const tableDraft = localDraft && localDraft.tableId === table?.id && localDraft.userId === user.id && localDraft.restaurantId === restaurant.id ? localDraft : null;
  const preferLocalDraft = !!tableDraft && (!isOnline() || tableDraft.syncPending || orderQuery.isRefetchError || (orderId !== null && !orderQuery.isFetchedAfterMount));
  const order = serverOrderClosed && !tableDraft?.syncPending ? null : preferLocalDraft
    ? (tableDraft?.order.status === 'open' ? tableDraft.order : null)
    : serverOrder ?? (tableDraft?.order.status === 'open' ? tableDraft.order : null);

  useEffect(() => {
    if (!serverOrderClosed || !table || !tableDraft || tableDraft.syncPending) return;
    deleteDraftIfClientOrderId(restaurant.id, user.id, table.id, tableDraft.clientOrderId).catch(() => undefined);
    if (draftRef.current?.clientOrderId === tableDraft.clientOrderId) {
      draftRef.current = null;
      setLocalDraft(null);
    }
  }, [serverOrderClosed, restaurant.id, user.id, table?.id, tableDraft?.clientOrderId, tableDraft?.syncPending]);

  // Reconcile a previously cached server bill if another terminal may have closed it.
  useEffect(() => {
    if (!table || !tableDraft || tableDraft.syncPending || tableDraft.order.id <= 0 || !isOnline()) return;
    if (table.open_order_id === tableDraft.order.id) return;
    let cancelled = false;
    api.orders.get(tableDraft.order.id).then(async (fresh) => {
      if (cancelled || draftRef.current?.syncPending || draftRef.current?.updatedAt !== tableDraft.updatedAt) return;
      if (fresh.status !== 'open') {
        await deleteDraftIfClientOrderId(restaurant.id, user.id, table.id, tableDraft.clientOrderId).catch(() => undefined);
        if (draftRef.current?.clientOrderId === tableDraft.clientOrderId) {
          draftRef.current = null;
          setLocalDraft(null);
        }
        return;
      }
      const saved = await saveDraft({ restaurantId: restaurant.id, userId: user.id, tableId: table.id, clientOrderId: tableDraft.clientOrderId, order: fresh, syncPending: false });
      if (cancelled) return;
      draftRef.current = saved;
      setLocalDraft(saved);
    }).catch(() => { /* Preserve the local snapshot if the API is unreachable. */ });
    return () => { cancelled = true; };
  }, [restaurant.id, user.id, table?.id, table?.open_order_id, tableDraft?.clientOrderId, tableDraft?.order.id, tableDraft?.syncPending]);

  const updateTableCache = (updated: Order) => {
    if (updated.table_id == null) return;
    const count = updated.status === 'open' ? updated.items.reduce((sum, line) => sum + line.quantity, 0) : 0;
    const hasSentKitchenItems = updated.status === 'open' && updated.items.some((line) => line.sent_qty > 0);
    const occupied = updated.status === 'open' && (count > 0 || hasSentKitchenItems);
    qc.setQueryData<DiningTable[]>(queryKeys.tables, (old) => old?.map((item) => item.id === updated.table_id ? {
      ...item,
      status: occupied ? 'occupied' : 'free',
      open_order_id: occupied && updated.id > 0 ? updated.id : null,
      item_count: count,
      total: occupied ? updated.total : 0
    } : item));
  };
  const requireOrder = async (): Promise<Order> => {
    const latestDraft = draftRef.current && draftRef.current.tableId === table?.id && draftRef.current.userId === user.id && draftRef.current.restaurantId === restaurant.id ? draftRef.current : null;
    const current = latestDraft?.syncPending
      ? (latestDraft.order.status === 'open' ? latestDraft.order : null)
      : (order ?? (latestDraft?.order.status === 'open' ? latestDraft.order : null));
    if (current) return current;
    // A server bill can be present in the page's initial payload even if the
    // IndexedDB write has not completed before the network drops.
    const cached = orderId !== null
      ? (qc.getQueryData<Order>(queryKeys.order(orderId)) ?? initialOrders.find((item) => item.id === orderId) ?? (initialOrder?.id === orderId ? initialOrder : null))
      : null;
    if (cached?.status === 'open') {
      const id = cached.client_order_id || `server-${cached.id}`;
      await persistDraft(cached, id, false);
      return cached;
    }
    return ensureOrder();
  };

  const persistDraft = async (next: Order, clientOrderId: string, syncPending: boolean) => {
    if (!table) throw new AppError('Select a table first.', { code: 'VALIDATION' });
    const saved = await saveDraft({ restaurantId: restaurant.id, userId: user.id, tableId: table.id, clientOrderId, order: next, syncPending, openActionQueued: false });
    draftRef.current = saved;
    setLocalDraft(saved);
    return next;
  };

  const persistOffline = async (next: Order, clientOrderId: string, action: OfflineAction | OfflineAction[]) => {
    if (!table) throw new AppError('Select a table first.', { code: 'VALIDATION' });
    const actionList = Array.isArray(action) ? action : [action];
    const expectedUpdatedAt = draftRef.current?.updatedAt;
    const saved = await saveDraftAndEnqueue({ restaurantId: restaurant.id, userId: user.id, tableId: table.id, clientOrderId, order: next, syncPending: true, openActionQueued: actionList.some((item) => item.type === 'open') || draftRef.current?.openActionQueued }, actionList);
    if (draftRef.current?.updatedAt === expectedUpdatedAt) {
      draftRef.current = saved;
      setLocalDraft(saved);
    }
    return next;
  };

  const ensureOrder = async (): Promise<Order> => {
    if (!table) throw new AppError('Select a table first.', { code: 'VALIDATION' });

    // A staff member can tap a dish immediately after selecting a table. The
    // table's IndexedDB restore effect may still be running, so read the draft
    // here as well instead of treating that short race as a missing bill.
    let draft = draftRef.current;
    const draftMatchesTable = (value: OfflineDraft | null | undefined) =>
      !!value && value.tableId === table.id && value.userId === user.id && value.restaurantId === restaurant.id;

    if (!draftMatchesTable(draft)) {
      draft = await getDraft(restaurant.id, user.id, table.id);
      if (draft) {
        draftRef.current = draft;
        setLocalDraft(draft);
      }
    }

    if (draftMatchesTable(draft) && draft!.order.status === 'open') {
      // A positive server order ID must still be the table's current session.
      // Never resurrect an old paid/closed bill just because IndexedDB retained
      // a snapshot from an earlier visit to this table.
      if (draft!.order.id > 0 && table.open_order_id !== draft!.order.id) {
        if (!isOnline()) {
          throw new AppError('Reconnect to confirm this table’s current bill before adding items.', { code: 'NETWORK' });
        }
        const staleClientOrderId = draft!.clientOrderId;
        let fresh: Order;
        try {
          fresh = await api.orders.get(draft!.order.id);
        } catch (error) {
          // A failed verification is not proof that the order was closed.
          // Preserve the durable draft and do not create a competing session.
          if (canQueue(error)) throw new AppError('Unable to confirm this table’s current bill. Keep the saved bill and retry when the connection returns.', { code: 'NETWORK' });
          throw error;
        }
        if (fresh.status === 'open') {
          if (table.open_order_id != null && table.open_order_id !== fresh.id) {
            throw new AppError('Another device has a different active bill for this table. Refresh the table before continuing.', { code: 'CONFLICT' });
          }
          // The order is still open; reconcile the table summary from the
          // authoritative order rather than creating a second session.
          await persistDraft(fresh, staleClientOrderId, false);
          qc.setQueryData<DiningTable[]>(queryKeys.tables, (old) => old?.map((item) => item.id === table.id
            ? { ...item, status: 'occupied', open_order_id: fresh.id, item_count: fresh.items.reduce((n, line) => n + line.quantity, 0), total: fresh.total }
            : item));
          return fresh;
        }
        await deleteDraftIfClientOrderId(restaurant.id, user.id, table.id, staleClientOrderId);
        if (draftRef.current?.clientOrderId === staleClientOrderId) {
          draftRef.current = null;
          setLocalDraft(null);
        }
        draft = null;
      } else {
        return draft!.order;
      }
    }

    const previousSessionClosingPending = !!draftMatchesTable(draft) && !!draft!.syncPending && (draft!.order.status === 'paid' || draft!.order.status === 'cancelled');

    // Reuse the server bill snapshot already loaded on this device. This is
    // important when the connection drops before the IndexedDB cache write
    // finishes for an occupied table.
    const cachedServerOrder = orderId !== null
      ? (qc.getQueryData<Order>(queryKeys.order(orderId)) ?? initialOrders.find((item) => item.id === orderId) ?? (initialOrder?.id === orderId ? initialOrder : null))
      : null;
    const availableServerOrder = serverOrder ?? (cachedServerOrder?.status === 'open' ? cachedServerOrder : null);

    if (!previousSessionClosingPending && availableServerOrder) {
      const clientOrderId = availableServerOrder.client_order_id || `server-${availableServerOrder.id}`;
      await persistDraft(availableServerOrder, clientOrderId, false);
      return availableServerOrder;
    }

    if (orderId !== null && !previousSessionClosingPending) {
      if (!isOnline()) throw new AppError('This table already has an open bill, but its bill details were not cached on this device. Reconnect and open this bill once before using it offline.', { code: 'NETWORK' });
      try {
        const fresh = await api.orders.get(orderId);
        await persistDraft(fresh, fresh.client_order_id || `server-${fresh.id}`, false);
        return fresh;
      } catch (error) {
        if (canQueue(error)) throw new AppError('The internet connection was lost and this table bill is not available in the local cache. Reconnect once to load the existing bill; new/free tables can still be billed offline.', { code: 'NETWORK' });
        throw error;
      }
    }

    const clientOrderId = makeClientId();
    if (isOnline() && !previousSessionClosingPending) {
      try {
        const opened = await api.orders.open(table.id, clientOrderId);
        await persistDraft(opened, clientOrderId, false);
        qc.setQueryData(queryKeys.order(opened.id), opened);
        return opened;
      } catch (error) {
        if (!canQueue(error)) throw error;
      }
    }

    const local = newLocalOrder(table);
    await persistDraft(local, clientOrderId, false);
    return local;
  };

  const change = useMutation({
    networkMode: 'always',
    mutationKey: queryKeys.billChange(table?.id),
    scope: { id: `bill-${table?.id ?? 0}` },
    // Every click is first represented in the local draft and durable action
    // queue. The background sync worker sends these actions in order; the UI
    // never waits for the network to show the new quantity.
    mutationFn: async ({ dish, delta }: { dish: MenuItem; delta: number }) => {
      if (!table) throw new AppError('Select a table first.', { code: 'VALIDATION' });
      const currentDraft = draftRef.current;
      const current = currentDraft && currentDraft.tableId === table.id && currentDraft.userId === user.id && currentDraft.restaurantId === restaurant.id && currentDraft.order.status === 'open'
        ? currentDraft.order
        : await ensureOrder();
      const clientOrderId = draftRef.current?.clientOrderId || current.client_order_id || `server-${current.id}`;
      const actions: OfflineAction[] = [];
      if (current.id < 0 && !draftRef.current?.openActionQueued) {
        actions.push({ id: makeClientId(), restaurantId: restaurant.id, userId: user.id, type: 'open', createdAt: nextActionTime(), table_id: table.id, client_order_id: clientOrderId });
      }
      actions.push({
        id: makeClientId(), restaurantId: restaurant.id, userId: user.id, type: 'add_item',
        table_id: table.id, createdAt: nextActionTime(),
        ...(current.id > 0 ? { order_id: current.id, ...(current.client_order_id ? { client_order_id: current.client_order_id } : {}) } : { client_order_id: clientOrderId }),
        menu_item_id: dish.id, snapshot_name: dish.name, snapshot_unit_price: dish.price, quantity: delta
      });
      return persistOffline(current, clientOrderId, actions);
    },
    onMutate: ({ dish, delta }) => {
      if (!table) return null;
      const previousDraft = draftRef.current;
      const previousTables = qc.getQueryData<DiningTable[]>(queryKeys.tables);
      const currentDraft = previousDraft && previousDraft.tableId === table.id && previousDraft.userId === user.id && previousDraft.restaurantId === restaurant.id && previousDraft.order.status === 'open'
        ? previousDraft
        : null;
      const base = currentDraft?.order ?? order ?? newLocalOrder(table);
      const clientOrderId = currentDraft?.clientOrderId || base.client_order_id || (base.id < 0 ? makeClientId() : `server-${base.id}`);
      const next = applyDelta(base, { id: dish.id, name: dish.name, price: dish.price }, delta);
      const optimisticUpdatedAt = Math.max(Date.now(), (previousDraft?.updatedAt ?? 0) + 1);
      const optimisticDraft: OfflineDraft = {
        key: `${restaurant.id}:${user.id}:${table.id}`,
        restaurantId: restaurant.id, userId: user.id, tableId: table.id,
        clientOrderId, order: next, syncPending: true,
        openActionQueued: currentDraft?.openActionQueued ?? false,
        updatedAt: optimisticUpdatedAt
      };
      // Update refs before React renders so back-to-back clicks compose against
      // the latest quantity instead of a stale render snapshot.
      draftRef.current = optimisticDraft;
      setLocalDraft(optimisticDraft);
      if (next.id > 0) {
        void qc.cancelQueries({ queryKey: queryKeys.order(next.id) });
        qc.setQueryData<Order>(queryKeys.order(next.id), next);
      }
      updateTableCache(next);
      return { previousDraft, previousTables, optimisticUpdatedAt, orderId: next.id };
    },
    onSuccess: (updated) => {
      if (updated.id > 0) qc.setQueryData(queryKeys.order(updated.id), updated);
      updateTableCache(updated);
    },
    onError: (error, _variables, context) => {
      // Roll back only if this failed click is still the latest local version;
      // never erase a later click that has already been applied optimistically.
      if (context && draftRef.current?.updatedAt === context.optimisticUpdatedAt) {
        draftRef.current = context.previousDraft ?? null;
        setLocalDraft(context.previousDraft ?? null);
        if (context.previousTables) qc.setQueryData(queryKeys.tables, context.previousTables);
      }
      toast.error('Could not save that item on this device. Please try again.');
      console.error('POS item action could not be saved:', error);
    }
  });

  const clear = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const current = await requireOrder();
      const clientOrderId = draftRef.current?.clientOrderId || current.client_order_id || `server-${current.id}`;
      const actionId = makeClientId();
      const next = localClear(current);

      // Every bill mutation goes through the same durable queue, even online.
      // This prevents a direct clear request overtaking earlier queued add_item actions.
      return persistOffline(next, clientOrderId, {
        id: actionId,
        restaurantId: restaurant.id,
        userId: user.id,
        type: 'clear_unsent',
        table_id: table!.id,
        createdAt: nextActionTime(),
        ...(current.id > 0 ? {
          order_id: current.id,
          ...(current.client_order_id ? { client_order_id: current.client_order_id } : {})
        } : { client_order_id: clientOrderId })
      });
    },
    onSuccess: (updated) => {
      if (updated.id > 0) qc.setQueryData(queryKeys.order(updated.id), updated);
      updateTableCache(updated);
      toast.success('Unsent items cleared');
    },
    onError: (error) => toast.error(normalizeError(error).message)
  });

  const send = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const current = await requireOrder();
      const clientOrderId = draftRef.current?.clientOrderId || current.client_order_id || `server-${current.id}`;
      const actionId = makeClientId();
      const occurredAt = new Date().toISOString();
      const next = localSend(current);

      // Preserve strict order with pending adds/removals during online/offline transitions.
      return persistOffline(next, clientOrderId, {
        id: actionId,
        restaurantId: restaurant.id,
        userId: user.id,
        type: 'send_to_kitchen',
        table_id: table!.id,
        createdAt: nextActionTime(),
        occurred_at: occurredAt,
        ...(current.id > 0 ? {
          order_id: current.id,
          ...(current.client_order_id ? { client_order_id: current.client_order_id } : {})
        } : { client_order_id: clientOrderId })
      });
    },
    onSuccess: (updated) => {
      if (updated.id > 0) qc.setQueryData(queryKeys.order(updated.id), updated);
      updateTableCache(updated);
      toast.success(`Sent to kitchen · ${label}${draftRef.current?.syncPending ? ' · waiting to sync' : ''}`);
    },
    onError: (error) => toast.error(normalizeError(error).message)
  });

  const buildLocalBill = (current: Order): Bill => ({
    bill_no: current.bill_no, offline_copy: true,
    date: new Date().toISOString(), status: current.status, table: table?.name ?? null,
    restaurant: { name: restaurant.name, address: restaurant.address, phone: restaurant.phone, currency: restaurant.currency, location: restaurant.location, gst_number: restaurant.gst_number, receipt_footer: restaurant.receipt_footer, receipt_paper_width: restaurant.receipt_paper_width },
    items: current.items.map((item) => ({ name: item.name, quantity: item.quantity, unit_price: item.unit_price, amount: Math.round(item.unit_price * item.quantity * 100) / 100 })),
    total: current.total
  });

  const print = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const current = await requireOrder();
      const clientOrderId = draftRef.current?.clientOrderId || current.client_order_id || `server-${current.id}`;
      const actionId = makeClientId();
      const occurredAt = new Date().toISOString();

      // Printing is a queued audit action; it never closes or frees the table.
      // Physical receipt output happens immediately from the local bill snapshot.
      const bill = buildLocalBill(current);
      await persistOffline(current, clientOrderId, {
        id: actionId,
        restaurantId: restaurant.id,
        userId: user.id,
        type: 'print',
        table_id: table!.id,
        createdAt: nextActionTime(),
        occurred_at: occurredAt,
        ...(current.id > 0 ? {
          order_id: current.id,
          ...(current.client_order_id ? { client_order_id: current.client_order_id } : {})
        } : { client_order_id: clientOrderId })
      });
      return bill;
    },
    onSuccess: async (bill) => {
      try {
        const { printReceiptDirect } = await import('@/lib/print/directPrinter');
        const connection = await printReceiptDirect(bill);
        setPrintRetryBill(null);
        toast.success(connection === 'qz' ? 'Bill sent to Windows printer.' : 'Bill sent to Android printer.');
      } catch (error) {
        setPrintRetryBill(bill);
        toast.error('Printer is not ready. Check the printer, then choose Print again.');
        console.warn('POS receipt print did not complete:', error);
      }
    },
    onError: (error) => toast.error(normalizeError(error).message)
  });

  const retryPrint = useCallback(async () => {
    if (!printRetryBill) return;
    try {
      const { printReceiptDirect } = await import('@/lib/print/directPrinter');
      const connection = await printReceiptDirect(printRetryBill);
      setPrintRetryBill(null);
      toast.success(connection === 'qz' ? 'Bill sent to Windows printer.' : 'Bill sent to Android printer.');
    } catch (error) {
      toast.error('Printer is still unavailable. Check the printer and try again.');
      console.warn('POS receipt retry did not complete:', error);
    }
  }, [printRetryBill, toast]);

  const pay = useMutation({
    networkMode: 'always',
    mutationFn: async (method: PaymentMethod) => {
      const current = await requireOrder();
      const clientOrderId = draftRef.current?.clientOrderId || current.client_order_id || `server-${current.id}`;
      const actionId = makeClientId();
      const occurredAt = new Date().toISOString();
      const paid: Order = { ...current, status: 'paid', payment_method: method };

      // Payment is also sequenced behind every prior queued action. The server
      // marks the order paid only when this action reaches the head of its session.
      return persistOffline(paid, clientOrderId, {
        id: actionId,
        restaurantId: restaurant.id,
        userId: user.id,
        type: 'pay',
        table_id: table!.id,
        createdAt: nextActionTime(),
        occurred_at: occurredAt,
        ...(current.id > 0 ? {
          order_id: current.id,
          ...(current.client_order_id ? { client_order_id: current.client_order_id } : {})
        } : { client_order_id: clientOrderId }),
        payment_method: method
      });
    },
    onSuccess: (paid) => {
      qc.setQueryData<DiningTable[]>(queryKeys.tables, (old) => old?.map((t) =>
        t.id === paid.table_id ? { ...t, open_order_id: null, item_count: 0, total: 0, status: 'free' } : t
      ));
      if (paid.id > 0) qc.removeQueries({ queryKey: queryKeys.order(paid.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboardSummary });
      toast.success(`Paid ${formatAmount(paid.total, currency)} · ${label}${draftRef.current?.syncPending ? ' · payment waiting to sync' : ''}`);
    },
    onError: (error) => toast.error(normalizeError(error).message)
  });

  const adjust = useCallback((dish: MenuItem, delta: number) => {
    if (!Number.isSafeInteger(delta) || delta === 0) return;

    if (delta > 0 && !dish.is_available) {
      toast.error(`${dish.name} is sold out`);
      return;
    }

    // Read the synchronous draft ref, not a possibly stale render snapshot.
    // This is important when the cashier taps + / - several times quickly.
    const currentDraft = draftRef.current;
    const currentOrder =
      currentDraft &&
      currentDraft.tableId === table?.id &&
      currentDraft.userId === user.id &&
      currentDraft.restaurantId === restaurant.id &&
      currentDraft.order.status === 'open'
        ? currentDraft.order
        : order;

    if (delta < 0) {
      const line = currentOrder?.items.find(
        (item) => item.menu_item_id === dish.id
      );

      // Nothing unsent remains to remove. Do not optimistically mutate and,
      // importantly, do not enqueue a negative action in IndexedDB.
      if (!line || line.quantity <= line.sent_qty) {
        return;
      }
    }

    change.mutate({ dish, delta });
  }, [change, toast, table?.id, user.id, restaurant.id, order]);

  const adjustLine = useCallback((line: OrderItem, delta: number) => {
    if (line.menu_item_id == null) return;
    adjust({
      id: line.menu_item_id,
      category_id: null,
      name: line.name,
      description: null,
      price: line.unit_price,
      is_veg: true,
      is_available: true,
      sort_order: 0
    }, delta);
  }, [adjust]);

  const qtyByDish = useMemo(() => {
    const map = new Map<number, number>();
    order?.items.forEach((item) => { if (item.menu_item_id != null) map.set(item.menu_item_id, item.quantity); });
    return map;
  }, [order?.items]);

  return {
    order,
    printRetryAvailable: !!printRetryBill,
    retryPrint,
    lines: order?.items ?? [],
    count: countItems(order),
    pending: pendingItems(order),
    total: order?.total ?? 0,
    qtyByDish,
    lineCount: order?.items.length ?? 0,
    subtitle: `${label}${order && order.items.length ? (pendingItems(order) ? ` · ${pendingItems(order)} not sent yet` : ' · all sent to kitchen') : ''}${order?.id && order.id < 0 ? ' · offline/local bill' : ''}`,
    isLoading: orderId !== null && orderQuery.isLoading && !localDraft,
    busy: clear.isPending || send.isPending || print.isPending || pay.isPending || change.isPending,
    label,
    adjust,
    adjustLine,
    clear: () => clear.mutate(),
    send: () => send.mutate(),
    print: () => print.mutate(),
    pay: (method: PaymentMethod) => pay.mutateAsync(method),
    receipt,
    closeReceipt: () => setReceipt(null)
  };
}
