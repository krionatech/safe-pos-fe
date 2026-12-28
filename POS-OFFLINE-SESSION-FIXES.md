# POS offline order/session fixes

## Business rule confirmed

- Print Bill records/prints a receipt only. It does not clear the order or free the table.
- Take Payment closes the open order. A paid order is not reused for a later table session.
- Every new offline session gets a fresh `client_order_id`; the backend creates one server order for that ID during sync.

## What changed

### Frontend

- Menu clicks now update the local bill and table cache optimistically before network synchronization.
- Each click is persisted as an idempotent action in IndexedDB. New local sessions enqueue `open` before `add_item`.
- IndexedDB v2 adds a metadata store for a transactionally allocated queue sequence. Existing actions/drafts are preserved; legacy actions are assigned sequence numbers in timestamp order when read or when the next action is queued.
- Draft timestamps are monotonic. Sync reconciliation uses compare-and-save and compare-and-delete, so a delayed server response for an old session cannot overwrite or delete a newer session on the same table.
- Initial server-rendered open orders are cached only while the current table still points to that exact open order.
- A stale positive-ID draft is verified against the server before reuse. A network failure preserves it and blocks a potentially conflicting new session.
- Per-item table refetches were removed; the local table cache is updated directly.
- Cashier status is reduced to Online, Offline – saved on this device, Syncing…, or Action needed. Raw sync error details are not displayed.

### Backend

- Order mutations acquire row locks inside their existing transactions, serializing quantity changes and payment against the same order.
- Opening a table session locks the table row and checks for an existing open order inside a transaction.
- Offline session creation uses the same table lock and updates table occupancy.
- Print rejects closed orders but does not modify order status or table status.
- Table summaries are derived from open orders, not stale item counts on the table row. Empty open orders still occupy their table; paid/missing orders return a fully free summary.
- Order totals and line quantity updates use shared tested domain rules.

## IndexedDB compatibility

The database name remains `restaurant-pos-offline`. The upgrade from version 1 to 2 adds only the `meta` object store. Existing `actions`, `drafts`, and `catalogs` stores are not cleared or recreated. Existing queued actions are migrated in place; no pending action or payment is intentionally deleted by the upgrade.

## Run

Frontend:

```bash
cd pos-fe
npm install
npm run typecheck
npm run dev
```

Backend:

```bash
cd Backend
npm install
npm run migrate
npm test
npm run dev
```

Configure the existing frontend/backend environment variables and database credentials before starting. Do not replace a production `.env` with the example file.

## Automated verification

- Frontend `npx tsc --noEmit`: passed.
- Backend `npm test`: 6/6 domain regression tests passed.
- Backend JavaScript `node --check`: passed for all `src/**/*.js` files.
- Next.js production build was attempted but could not complete because the Linux SWC binary was not present and the environment could not reach npm registry to download it.

## Remaining environment-dependent verification

The ZIP does not contain production credentials or a running MySQL instance. The following still require staging integration tests: real IndexedDB reload/close/reopen, online/offline transitions, two physical devices editing one table, payment provider retries, real-time event delivery, and printer failure/retry. In a two-device offline conflict, the first session accepted by the server remains authoritative; the conflicting device's queued actions are retained and surfaced as Action needed rather than silently discarded.

## Tax/discount note

The supplied order schema/API calculates `subtotal` and `total` from item lines and does not include tax or discount configuration. No tax rate or discount policy was invented or changed.

## Follow-up reliability changes

- Empty open sessions with no bill lines and no kitchen ticket now show as **Free**. When a new session is opened, an old empty unsent session is cancelled and a fresh session ID is created. A session with a kitchen ticket remains occupied.
- Clearing the final unsent line cancels the empty session and frees the table; already-sent kitchen quantities are preserved.
- Table summaries are derived from the newest open order and its kitchen-ticket state. Selected-table UI no longer carries a paid order's count/total into the free table tile.
- A missing server order can be recreated during sync only from a queued add-item snapshot and only if the table has no other active bill or kitchen ticket. Paid/closed orders are never reopened; unsafe conflicts remain queued for resolution.
- QZ Tray certificate and SHA-512 signing endpoints are implemented on the backend. The private key stays server-side. The frontend retries a dropped QZ connection and offers an explicit Print again action after failure without repeating payment.
- Reconnect refreshes only the POS datasets that can have changed instead of invalidating every query. The idle health check no longer flashes the Syncing indicator when the queue is empty.
