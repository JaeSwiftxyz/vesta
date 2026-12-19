import { addVideoSpend, type VideoSpend } from "./videoSpend.js";

let database: Promise<IDBDatabase> | undefined;
let dbInstance: IDBDatabase | undefined;

export function storageWarning() {
  window.dispatchEvent(new Event("venice-storage-error"));
}

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("venice-chat", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("records");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      dbInstance = open.result;
      resolve(open.result);
    };
  });
  return database;
}

async function record<T>(name: string, update?: (prior: T | undefined) => T, overwrite = false) {
  const db = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const transaction = db.transaction("records", update ? "readwrite" : "readonly");
    const records = transaction.objectStore("records");
    if (overwrite && update) {
      records.put(update(undefined), name);
      transaction.oncomplete = () => resolve(undefined);
      transaction.onabort = () => reject(transaction.error);
      return;
    }
    const get = records.get(name);
    let result: T | undefined;
    get.onsuccess = () => {
      result = get.result;
      if (update) {
        result = update(result);
        records.put(result, name);
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
  });
}

function putNow<T>(name: string, value: T) {
  const db = dbInstance;
  if (!db) return Promise.reject(new Error("Chat storage is not open."));
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("records", "readwrite");
    transaction.objectStore("records").put(value, name);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

const unread = new Set<string>();
const pending = new Map<string, unknown>();

export async function readRecord<T>(name: string) {
  try {
    return await record<T>(name);
  } catch {
    unread.add(name);
    storageWarning();
  }
}

export async function writeRecord<T>(name: string, value: T) {
  if (unread.has(name)) return;
  pending.set(name, value);
  try {
    if (!dbInstance) await openDatabase();
    while (pending.has(name) && !unread.has(name)) {
      const latest = pending.get(name) as T;
      pending.delete(name);
      await putNow(name, latest);
    }
  } catch {
    storageWarning();
  }
}

export function flushPendingWrites() {
  const db = dbInstance;
  if (!db) return;
  for (const [name, value] of pending) {
    if (unread.has(name)) continue;
    const transaction = db.transaction("records", "readwrite");
    transaction.objectStore("records").put(value, name);
  }
}

export function addCost(amount: number) {
  return record<number>("spend", (prior) => (prior ?? 0) + amount).catch(storageWarning);
}

/** Separate record in the same store, so the chat total stays untouched. */
export function addVideoCost(amount: number) {
  return record<VideoSpend>("video-spend", (prior) => addVideoSpend(prior, amount)).catch(storageWarning);
}
