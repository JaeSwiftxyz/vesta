import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../config/mode";

const slot = "venice-chat-credential";
let pending = new AbortController();

export function browserToken() {
  return sessionStorage.getItem(slot) || localStorage.getItem(slot);
}

export function requestSignal() {
  return pending.signal;
}

export async function status(): Promise<[boolean, boolean]> {
  if (desktop) return invoke("status");
  return [!!browserToken(), !sessionStorage.getItem(slot) && !!localStorage.getItem(slot)];
}

export async function changeCredential(value: string | null, remember: boolean) {
  if (desktop) {
    if (value === null) await invoke("forget");
    else await invoke("save", { value, remember });
    return;
  }
  pending.abort();
  pending = new AbortController();
  const next = value === null ? null : value || browserToken();
  if (next) {
    const target = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    target.setItem(slot, next);
    other.removeItem(slot);
  } else {
    try {
      sessionStorage.removeItem(slot);
    } finally {
      localStorage.removeItem(slot);
    }
  }
}

export function watchCredentials(refresh: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key && event.key !== slot) return;
    pending.abort();
    pending = new AbortController();
    refresh();
  };
  window.addEventListener("storage", sync);
  return () => window.removeEventListener("storage", sync);
}
