export interface VideoRecord {
  id: string;
  createdAt: number;
  prompt: string;
  model: string;
  duration: string;
  resolution: string;
  estimatedCostUsd: number;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
}

export const maxHistoryBytes = 150 * 1024 * 1024;
const storeName = "videos";
type Change = { save: VideoRecord } | { remove: string } | "clear";

export function retainedVideos(clips: VideoRecord[]) {
  const newest = [...clips].sort((a, b) => b.createdAt - a.createdAt);
  let bytes = 0;
  const index = newest.findIndex((clip, i) => {
    bytes += clip.blob.size;
    return i >= 12 || bytes > maxHistoryBytes;
  });
  return index < 0 ? newest : newest.slice(0, index);
}

// Read, prune and insert in one transaction so concurrent tabs cannot exceed
// either limit. An aborted write also rolls back any evictions.
export function videoHistory(change?: Change): Promise<VideoRecord[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("vesta-video-history-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: "id" });
    let blocked = false;
    request.onblocked = () => { blocked = true; reject(new Error("Storage blocked")); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (blocked) return;
        const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
        const store = tx.objectStore(storeName);
        let rows: VideoRecord[] = [];
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(rows);
        if (change === "clear") {
          store.clear();
          return;
        }
        if (change && "remove" in change) store.delete(change.remove);
        const read = store.getAll();
        read.onsuccess = () => {
          rows = read.result.sort((a, b) => b.createdAt - a.createdAt);
          if (!change || !("save" in change)) return;
          const clip = change.save;
          if (clip.blob.size > maxHistoryBytes) {
            tx.abort();
            return;
          }
          store.add(clip);
          const all = [clip, ...rows];
          rows = retainedVideos(all);
          for (const row of all) if (!rows.includes(row)) store.delete(row.id);
        };
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
