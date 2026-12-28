import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { api } from '@/services/client';
import { useAuth } from '@/hooks/useAuth';

import {
  deleteActions,
  deleteDraftIfClientOrderId,
  getDrafts,
  getPendingActions,
  saveDraftIfUnchanged,
} from '@/lib/offline/store';

import { queryKeys } from '@/lib/queryKeys';
import { normalizeError } from '@/lib/errors';
import { env } from '@/lib/env';

const HEALTH_TIMEOUT = 3500;
const RETRY_DELAY = 30000;
const SYNC_BATCH_SIZE = 200;

export function useOfflineSync() {
  const { restaurant, user } = useAuth();
  const qc = useQueryClient();

  const [online, setOnline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');

  // Keep the latest online state available inside async callbacks.
  const onlineRef = useRef(false);

  // Prevent overlapping health checks and sync requests.
  const probeRunning = useRef(false);
  const running = useRef(false);

  // Temporary retry delay instead of permanently blocking synchronization.
  const retryAfter = useRef(0);

  const updateOnlineStatus = useCallback((value: boolean) => {
    onlineRef.current = value;
    setOnline(value);
  }, []);

const checkConnection = useCallback(async (): Promise<boolean> => {
  const reachable =
    typeof navigator !== 'undefined' && navigator.onLine;

  updateOnlineStatus(reachable);

  return reachable;
}, [updateOnlineStatus]);

  const refreshCount = useCallback(async () => {
    try {
      const actions = await getPendingActions(
        restaurant.id,
        user.id
      );

      setPendingCount(actions.length);

      return actions;
    } catch (error) {
      console.error(
        'Unable to read offline POS queue:',
        error
      );

      return [];
    }
  }, [restaurant.id, user.id]);

  const invalidatePOSQueries = useCallback(() => {
    void qc.invalidateQueries({
      queryKey: queryKeys.tables,
    });

    void qc.invalidateQueries({
      queryKey: queryKeys.tickets,
    });

    void qc.invalidateQueries({
      queryKey: queryKeys.dashboardSummary,
    });
  }, [qc]);

  const syncNow = useCallback(async (force = false) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.onLine ||
      running.current
    ) {
      return;
    }

    // Automatic retry waits for the delay.
    // Manual retry with syncNow(true) bypasses it.
    if (!force && Date.now() < retryAfter.current) {
      return;
    }

    running.current = true;

    let completedSuccessfully = false;

    try {
      const reachable = await checkConnection();

      if (!reachable) {
        return;
      }

      if (force) {
        retryAfter.current = 0;
      }

      let actions = await refreshCount();

      if (!actions.length) {
        setSyncError(false);
        setSyncMessage('');
        completedSuccessfully = true;
        return;
      }

      setSyncing(true);
      setSyncError(false);
      setSyncMessage('');

      while (actions.length > 0) {
        const batch = actions.slice(0, SYNC_BATCH_SIZE);

        const batchIds = new Set(
          batch.map((action) => action.id)
        );

        // Recover table_id for older queued actions.
        // Do not modify the original IndexedDB actions.
        const queuedDrafts = await getDrafts(
          restaurant.id,
          user.id
        );

        const tableByClientOrderId = new Map<
          string,
          number
        >(
          queuedDrafts.map((draft) => [
            draft.clientOrderId,
            draft.tableId,
          ])
        );

        const payload = batch.map(
          ({
            id,
            type,
            occurred_at,
            table_id,
            order_id,
            client_order_id,
            menu_item_id,
            snapshot_name,
            snapshot_unit_price,
            quantity,
            payment_method,
          }) => ({
            id,
            type,
            occurred_at,

            table_id:
              table_id ??
              (client_order_id
                ? tableByClientOrderId.get(client_order_id)
                : undefined),

            order_id,
            // Older app versions stored a local-only `server-<id>` fallback.
            // Omit it from the API payload; it is not a real server session ID.
            client_order_id:
              order_id != null && order_id > 0 && client_order_id === `server-${order_id}`
                ? undefined
                : client_order_id,
            menu_item_id,
            snapshot_name,
            snapshot_unit_price,
            quantity,
            payment_method,
          })
        );

        const result = await api.orders.syncOffline(payload);

        // Delete only actions that:
        // 1. Were included in this batch.
        // 2. Were explicitly acknowledged by the server.
        const acknowledgedIds = Array.isArray(
          result.synced_action_ids
        )
          ? result.synced_action_ids.filter(
              (id: string) => batchIds.has(id)
            )
          : [];

        if (acknowledgedIds.length > 0) {
          await deleteActions(acknowledgedIds);
        }

        // Update local drafts from server-confirmed orders.
        if (result.orders?.length) {
          for (const item of result.orders) {
            void qc.invalidateQueries({
              queryKey: queryKeys.order(item.id),
            });
          }

          const draftsForRestaurant = await getDrafts(
            restaurant.id,
            user.id
          );

          for (const draft of draftsForRestaurant) {
            const syncedOrder = result.orders.find(
              (item) =>
                item.id === draft.order.id ||
                (
                  item.client_order_id &&
                  item.client_order_id === draft.clientOrderId
                )
            );

            if (!syncedOrder) {
              continue;
            }

            // A paid order must not remain as an active local draft.
            if (syncedOrder.status === 'paid') {
              await deleteDraftIfClientOrderId(
                restaurant.id,
                user.id,
                draft.tableId,
                draft.clientOrderId
              );

              continue;
            }

            const freshOrder = await api.orders
              .get(syncedOrder.id)
              .catch(() => null);

            const updatedOrder = freshOrder ?? {
              ...draft.order,
              id: syncedOrder.id,
              bill_no: syncedOrder.bill_no,
              client_order_id: syncedOrder.client_order_id,
            };

            // Do not overwrite a newer cashier edit.
            const saved = await saveDraftIfUnchanged(
              {
                restaurantId: draft.restaurantId,
                userId: draft.userId,
                tableId: draft.tableId,
                clientOrderId: draft.clientOrderId,
                updatedAt: draft.updatedAt,
              },
              {
                restaurantId: draft.restaurantId,
                userId: draft.userId,
                tableId: draft.tableId,
                clientOrderId: draft.clientOrderId,
                order: updatedOrder,
                syncPending: false,
                openActionQueued: false,
              }
            );

            if (saved) {
              qc.setQueryData(
                queryKeys.order(syncedOrder.id),
                updatedOrder
              );
            }
          }
        }

        // Read the queue again after processing the batch.
        actions = await refreshCount();

        const failedActions = Array.isArray(
          result.failed_actions
        )
          ? result.failed_actions
          : [];

        // Stop if the server reported failed actions.
        // Keep those actions in IndexedDB for a later retry.
        if (failedActions.length > 0) {
          const firstFailure = failedActions[0];

          console.warn(
            'Some POS actions need attention:',
            failedActions
          );

          setSyncError(true);
          setSyncMessage(
            firstFailure?.message ||
              'Some saved changes need attention. Your pending data is preserved.'
          );

          retryAfter.current = Date.now() + RETRY_DELAY;

          break;
        }

        // If the server did not acknowledge every action,
        // do not retry the same batch endlessly.
        if (
          acknowledgedIds.length === 0 ||
          acknowledgedIds.length < batch.length
        ) {
          console.warn(
            'POS sync stopped because the server did not acknowledge the complete batch.',
            {
              sent: batch.length,
              acknowledged: acknowledgedIds.length,
              remaining: actions.length,
            }
          );

          setSyncError(true);
          setSyncMessage(
            'Some saved changes are still waiting to sync. Your data has been preserved.'
          );

          retryAfter.current = Date.now() + RETRY_DELAY;

          break;
        }
      }

      // Only mark drafts clean when the queue is completely empty.
      const remainingActions = await refreshCount();

      if (remainingActions.length === 0) {
        const drafts = await getDrafts(
          restaurant.id,
          user.id
        );

        for (const draft of drafts) {
          if (draft.order.status === 'paid') {
            await deleteDraftIfClientOrderId(
              restaurant.id,
              user.id,
              draft.tableId,
              draft.clientOrderId
            );

            continue;
          }

          if (draft.syncPending) {
            await saveDraftIfUnchanged(
              {
                restaurantId: draft.restaurantId,
                userId: draft.userId,
                tableId: draft.tableId,
                clientOrderId: draft.clientOrderId,
                updatedAt: draft.updatedAt,
              },
              {
                restaurantId: draft.restaurantId,
                userId: draft.userId,
                tableId: draft.tableId,
                clientOrderId: draft.clientOrderId,
                order: draft.order,
                syncPending: false,
                openActionQueued: draft.openActionQueued,
              }
            );
          }
        }

        invalidatePOSQueries();

        setSyncError(false);
        setSyncMessage('');

        window.dispatchEvent(
          new Event('pos-offline-synced')
        );

        retryAfter.current = 0;
        completedSuccessfully = true;
      }
    } catch (error) {
      const normalized = normalizeError(error);

      console.warn(
        'POS offline sync is pending:',
        error
      );

      setSyncError(true);

      setSyncMessage(
        'Some saved changes need attention. Your pending data is preserved. Sync will retry automatically.'
      );

      // Do not permanently block synchronization.
      retryAfter.current = Date.now() + RETRY_DELAY;

      await refreshCount();
    } finally {
      running.current = false;
      setSyncing(false);

      if (completedSuccessfully) {
        setSyncError(false);
        setSyncMessage('');
      }
    }
  }, [
    restaurant.id,
    user.id,
    checkConnection,
    refreshCount,
    qc,
    invalidatePOSQueries,
  ]);

  useEffect(() => {
    let mounted = true;

    const onOnline = () => {
      void checkConnection().then((reachable) => {
        if (mounted && reachable) {
          void syncNow();
        }
      });
    };

    const onOffline = () => {
      updateOnlineStatus(false);
    };

    const onQueueUpdated = () => {
      void refreshCount().then(() => {
        if (
          mounted &&
          typeof navigator !== 'undefined' &&
          navigator.onLine
        ) {
          void syncNow();
        }
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    window.addEventListener(
      'pos-offline-queue-updated',
      onQueueUpdated
    );

    void checkConnection().then((reachable) => {
      if (mounted && reachable) {
        void syncNow();
      }
    });



    return () => {
      mounted = false;

      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);

      window.removeEventListener(
        'pos-offline-queue-updated',
        onQueueUpdated
      );
    };
  }, [
    checkConnection,
    refreshCount,
    syncNow,
    updateOnlineStatus,
  ]);

  return {
    online,
    pendingCount,
    syncing,
    syncError,
    syncMessage,
    syncNow,
  };
}
