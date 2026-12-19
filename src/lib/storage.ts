import type { ChatsStore } from "../types";

const STORAGE_KEY = "venice-chat-store-v1";

export function loadLocalStore(): ChatsStore | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChatsStore;
    if (!parsed || !Array.isArray(parsed.chats)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalStore(store: ChatsStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota or private mode can block this write. IndexedDB remains the larger store.
  }
}

export async function loadFileStore(): Promise<ChatsStore | null> {
  try {
    const res = await fetch("/api/chats");
    if (!res.ok) return null;
    const data = (await res.json()) as ChatsStore;
    if (!data || !Array.isArray(data.chats)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveFileStore(store: ChatsStore): Promise<void> {
  try {
    await fetch("/api/chats", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(store),
    });
  } catch {
    // File backup is best-effort; browser storage remains source of truth for the session.
  }
}
