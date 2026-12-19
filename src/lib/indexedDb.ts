import { addVideoSpend, type VideoSpend } from "./videoSpend.js";

let database: Promise<IDBDatabase> | undefined;

export function storageWarning() {
  window.dispatchEvent(new Event("venice-storage-error"));
}

async function record<T>(name: string, update?: (prior: T | undefined) => T, overwrite = false) {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("venice-chat", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("records");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  const db = await database;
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

const unread = new Set<string>();
export async function readRecord<T>(name: string) {
  try {
    return await record<T>(name);
  } catch {
    unread.add(name);
    storageWarning();
  }
}

export async function writeRecord<T>(name: string, value: T) {
  if (!unread.has(name)) await record<T>(name, () => value, true).catch(storageWarning);
}

export function addCost(amount: number) {
  return record<number>("spend", (prior) => (prior ?? 0) + amount).catch(storageWarning);
}

/** Separate record in the same store, so the chat total stays untouched. */
export function addVideoCost(amount: number) {
  return record<VideoSpend>("video-spend", (prior) => addVideoSpend(prior, amount)).catch(storageWarning);
}
