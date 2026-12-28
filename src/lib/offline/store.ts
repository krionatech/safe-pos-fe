import type { Category, DiningTable, MenuItem, Order } from '@/types/api';

const DB_NAME = 'restaurant-pos-offline';
const DB_VERSION = 2;
type ActionType = 'open' | 'add_item' | 'clear_unsent' | 'send_to_kitchen' | 'print' | 'pay';
export interface OfflineAction {
  id: string;
  restaurantId: number;
  userId: number;
  type: ActionType;
  createdAt: number;
  sequence?: number;
  occurred_at?: string;
  table_id?: number;
  order_id?: number;
  client_order_id?: string;
  menu_item_id?: number;
  snapshot_name?: string;
  snapshot_unit_price?: number;
  quantity?: number;
  payment_method?: 'cash' | 'card' | 'upi';
}
export interface OfflineDraft {
  key: string;
  restaurantId: number;
  userId: number;
  tableId: number;
  clientOrderId: string;
  order: Order;
  syncPending: boolean;
  openActionQueued?: boolean;
  updatedAt: number;
}
export interface OfflineCatalog {
  key: string;
  restaurantId: number;
  categories: Category[];
  menu: MenuItem[];
  tables: DiningTable[];
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const available = () => typeof window !== 'undefined' && 'indexedDB' in window;

function openDb(): Promise<IDBDatabase> {
  if (!available()) return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('actions')) db.createObjectStore('actions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('catalogs')) db.createObjectStore('catalogs', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(request.error ?? new Error('Unable to open offline storage.')); };
    request.onblocked = () => { dbPromise = null; reject(new Error('Offline storage upgrade is blocked by another tab.')); };
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage request failed.'));
  });
}
function key(restaurantId: number, userId: number, tableId: number) { return `${restaurantId}:${userId}:${tableId}`; }

function transactionDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Offline storage transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Offline storage transaction was cancelled.'));
  });
}


export async function saveCatalog(value: Omit<OfflineCatalog, 'key' | 'savedAt'>) {
  const db = await openDb();
  const row: OfflineCatalog = { ...value, key: String(value.restaurantId), savedAt: Date.now() };
  const tx = db.transaction('catalogs', 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore('catalogs').put(row);
  await done;
}
export async function getCatalog(restaurantId: number) {
  const db = await openDb();
  return (await requestResult<OfflineCatalog | undefined>(db.transaction('catalogs').objectStore('catalogs').get(String(restaurantId)))) ?? null;
}
export async function saveDraft(value: Omit<OfflineDraft, 'key' | 'updatedAt'>) {
  const db = await openDb();
  const storeKey = key(value.restaurantId, value.userId, value.tableId);
  const tx = db.transaction('drafts', 'readwrite');
  const done = transactionDone(tx);
  const store = tx.objectStore('drafts');
  const request = store.get(storeKey);
  let row: OfflineDraft;
  request.onsuccess = () => {
    const previous = request.result as OfflineDraft | undefined;
    row = { ...value, key: storeKey, updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) };
    store.put(row);
  };
  await done;
  return row!;
}

export async function saveDraftAndEnqueue(value: Omit<OfflineDraft, 'key' | 'updatedAt'>, action: OfflineAction | OfflineAction[]) {
  const db = await openDb();
  const actions = Array.isArray(action) ? action : [action];
  const storeKey = key(value.restaurantId, value.userId, value.tableId);
  const tx = db.transaction(['drafts', 'actions', 'meta'], 'readwrite');
  const draftStore = tx.objectStore('drafts');
  const actionStore = tx.objectStore('actions');
  const metaStore = tx.objectStore('meta');
  const draftRequest = draftStore.get(storeKey);
  const actionsRequest = actionStore.getAll();
  const sequenceRequest = metaStore.get('queue-sequence');
  let row: OfflineDraft;
  let draftReady = false;
  let actionsReady = false;
  let sequenceReady = false;
  let previousDraft: OfflineDraft | undefined;
  let queuedActions: OfflineAction[] = [];
  let sequence = 0;
  const writeWhenReady = () => {
    if (!draftReady || !actionsReady || !sequenceReady) return;
    // Migrate pre-v2 queue rows in place, preserving their original timestamp
    // order. The IndexedDB transaction serializes this counter across tabs.
    queuedActions
      .filter((item) => item.sequence == null)
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((item) => { item.sequence = ++sequence; actionStore.put(item); });
    row = {
      ...value,
      openActionQueued: actions.some((item) => item.type === 'open') || value.openActionQueued,
      key: storeKey,
      updatedAt: Math.max(Date.now(), (previousDraft?.updatedAt ?? 0) + 1)
    };
    draftStore.put(row);
    actions.forEach((item) => actionStore.put({ ...item, sequence: ++sequence }));
    metaStore.put({ key: 'queue-sequence', value: sequence });
  };
  draftRequest.onsuccess = () => { previousDraft = draftRequest.result as OfflineDraft | undefined; draftReady = true; writeWhenReady(); };
  actionsRequest.onsuccess = () => { queuedActions = actionsRequest.result as OfflineAction[]; actionsReady = true; writeWhenReady(); };
  sequenceRequest.onsuccess = () => { sequence = Number(sequenceRequest.result?.value || 0); sequenceReady = true; writeWhenReady(); };
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Unable to save offline POS action.'));
    tx.onabort = () => reject(tx.error ?? new Error('Offline POS action was cancelled.'));
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('pos-offline-queue-updated'));
  return row!;
}

export async function getDraft(restaurantId: number, userId: number, tableId: number) {
  const db = await openDb();
  return (await requestResult<OfflineDraft | undefined>(db.transaction('drafts').objectStore('drafts').get(key(restaurantId, userId, tableId)))) ?? null;
}
export async function getDrafts(restaurantId: number, userId: number) {
  const db = await openDb();
  const all = await requestResult<OfflineDraft[]>(db.transaction('drafts').objectStore('drafts').getAll());
  return all.filter((row) => row.restaurantId === restaurantId && row.userId === userId);
}
export async function deleteDraft(restaurantId: number, userId: number, tableId: number) {
  const db = await openDb();
  const tx = db.transaction('drafts', 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore('drafts').delete(key(restaurantId, userId, tableId));
  await done;
}

/** Delete a draft only when it still belongs to the session being acknowledged.
 * This prevents a delayed payment acknowledgement for session A from deleting
 * a newer session B created on the same table.
 */
export async function deleteDraftIfClientOrderId(restaurantId: number, userId: number, tableId: number, clientOrderId: string) {
  const db = await openDb();
  const storeKey = key(restaurantId, userId, tableId);
  const tx = db.transaction('drafts', 'readwrite');
  const done = transactionDone(tx);
  const store = tx.objectStore('drafts');
  const request = store.get(storeKey);
  request.onsuccess = () => {
    const current = request.result as OfflineDraft | undefined;
    if (current?.clientOrderId === clientOrderId) store.delete(storeKey);
  };
  await done;
}

/** Update a synchronized draft only if no newer local edit replaced it. */
export async function saveDraftIfUnchanged(
  expected: Pick<OfflineDraft, 'restaurantId' | 'userId' | 'tableId' | 'clientOrderId' | 'updatedAt'>,
  value: Omit<OfflineDraft, 'key' | 'updatedAt'>
) {
  const db = await openDb();
  const storeKey = key(expected.restaurantId, expected.userId, expected.tableId);
  const tx = db.transaction('drafts', 'readwrite');
  const done = transactionDone(tx);
  const store = tx.objectStore('drafts');
  const request = store.get(storeKey);
  let saved: OfflineDraft | null = null;
  request.onsuccess = () => {
    const current = request.result as OfflineDraft | undefined;
    if (!current || current.clientOrderId !== expected.clientOrderId || current.updatedAt !== expected.updatedAt) return;
    saved = { ...value, key: storeKey, updatedAt: Math.max(Date.now(), current.updatedAt + 1) };
    store.put(saved);
  };
  await done;
  return saved;
}

export async function getPendingActions(restaurantId: number, userId: number) {
  const db = await openDb();
  const tx = db.transaction(['actions', 'meta'], 'readwrite');
  const actionStore = tx.objectStore('actions');
  const metaStore = tx.objectStore('meta');
  const allRequest = actionStore.getAll();
  const sequenceRequest = metaStore.get('queue-sequence');
  let all: OfflineAction[] = [];
  let sequence = 0;
  let allReady = false;
  let sequenceReady = false;
  const migrate = () => {
    if (!allReady || !sequenceReady) return;
    all.filter((item) => item.sequence == null)
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((item) => { item.sequence = ++sequence; actionStore.put(item); });
    metaStore.put({ key: 'queue-sequence', value: sequence });
  };
  allRequest.onsuccess = () => { all = allRequest.result as OfflineAction[]; allReady = true; migrate(); };
  sequenceRequest.onsuccess = () => { sequence = Number(sequenceRequest.result?.value || 0); sequenceReady = true; migrate(); };
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Unable to read offline POS actions.'));
    tx.onabort = () => reject(tx.error ?? new Error('Offline POS queue read was cancelled.'));
  });
  return all.filter((row) => row.restaurantId === restaurantId && row.userId === userId)
    .sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
}
export async function deleteActions(ids: string[]) {
  if (!ids.length) return;
  const db = await openDb();
  const tx = db.transaction('actions', 'readwrite');
  const store = tx.objectStore('actions');
  ids.forEach((id) => store.delete(id));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Unable to clear synced offline actions.'));
    tx.onabort = () => reject(tx.error ?? new Error('Offline queue update was cancelled.'));
  });
}

let lastActionTime = 0;
export function nextActionTime() {
  lastActionTime = Math.max(Date.now() * 1000, lastActionTime + 1);
  return lastActionTime;
}

export function makeClientId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `pos-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
