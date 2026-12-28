import type { Order } from '@/types/api';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export const countItems = (order?: Order | null) =>
  order
    ? order.items.reduce((total, item) => total + item.quantity, 0)
    : 0;

export const pendingItems = (order?: Order | null) =>
  order
    ? order.items.reduce(
        (total, item) => total + Math.max(0, item.quantity - item.sent_qty),
        0
      )
    : 0;

/**
 * Apply one cashier quantity delta to a bill.
 *
 * Rules:
 * - Quantities are whole-number deltas.
 * - A line can never go below zero.
 * - Kitchen-sent quantity cannot be removed by the normal minus button.
 * - A decrement for a missing line is a no-op (never a queued negative line).
 * - A no-op returns the original order object.
 */
export function applyDelta(
  order: Order,
  dish: { id: number; name: string; price: number },
  delta: number
): Order {
  if (!Number.isSafeInteger(delta) || delta === 0) return order;

  const index = order.items.findIndex(
    (item) => item.menu_item_id === dish.id
  );

  if (index < 0) {
    if (delta < 0) return order;

    const items = [
      ...order.items,
      {
        id: -dish.id,
        order_id: order.id,
        menu_item_id: dish.id,
        name: dish.name,
        unit_price: dish.price,
        quantity: delta,
        sent_qty: 0,
      },
    ];

    const total = round2(
      items.reduce(
        (sum, item) => sum + item.unit_price * item.quantity,
        0
      )
    );

    return { ...order, items, subtotal: total, total };
  }

  const current = order.items[index];
  const currentQuantity = Math.max(0, Number(current.quantity) || 0);
  const sentQuantity = Math.max(
    0,
    Math.min(currentQuantity, Number(current.sent_qty) || 0)
  );

  // Do not allow the cashier to reduce quantities already sent to kitchen.
  const nextQuantity = Math.max(
    sentQuantity,
    currentQuantity + delta
  );

  if (nextQuantity === currentQuantity) return order;

  const items = [...order.items];

  if (nextQuantity === 0) {
    items.splice(index, 1);
  } else {
    items[index] = {
      ...current,
      quantity: nextQuantity,
      sent_qty: sentQuantity,
    };
  }

  const total = round2(
    items.reduce(
      (sum, item) => sum + item.unit_price * item.quantity,
      0
    )
  );

  return { ...order, items, subtotal: total, total };
}
