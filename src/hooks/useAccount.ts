import { standalone } from "../config/mode";
import { balance as fetchBalance } from "../services/venice";
import { addCost, addVideoCost, readRecord, writeRecord } from "../lib/indexedDb";
import { addVideoSpend, allTimeUsd, emptyVideoSpend, readVideoSpend, type VideoSpend } from "../lib/videoSpend.js";
import { useEffect, useState } from "react";
import type { PromptPreset } from "../types";

export function useBalance(tick: number, connected: boolean) {
  const [balance, setBalance] = useState<{ usd: number | null; diem: number | null }>({
    usd: null,
    diem: null,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (standalone) {
          setBalance({ usd: null, diem: null });
          if (connected) {
            const data = await fetchBalance();
            if (!cancelled) setBalance(data);
          }
          return;
        }
        const res = await fetch("/api/balance");
        const data = (await res.json().catch(() => ({}))) as { usd?: unknown; diem?: unknown };
        if (cancelled) return;
        setBalance({
          usd: typeof data.usd === "number" ? data.usd : null,
          diem: typeof data.diem === "number" ? data.diem : null,
        });
      } catch {
        if (!cancelled) setBalance({ usd: null, diem: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tick, connected]);

  return balance;
}

export function useSpend() {
  const [totalUsd, setTotalUsd] = useState(0);
  const [video, setVideo] = useState<VideoSpend>(emptyVideoSpend);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (standalone) {
          const total = await readRecord<number>("spend");
          const saved = await readRecord<VideoSpend>("video-spend");
          if (cancelled) return;
          setTotalUsd(total ?? 0);
          setVideo(readVideoSpend(saved));
          return;
        }
        const res = await fetch("/api/spend");
        const data = (await res.json().catch(() => ({}))) as { totalUsd?: unknown; video?: unknown };
        if (cancelled) return;
        if (typeof data.totalUsd === "number") setTotalUsd(data.totalUsd);
        setVideo(readVideoSpend(data.video));
      } catch {
        // The chat total still updates even if the disk total cannot be read.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function addSpend(amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    try {
      if (standalone) {
        const total = await addCost(amount);
        if (typeof total === "number") setTotalUsd(total);
        return;
      }
      const res = await fetch("/api/spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addUsd: amount }),
      });
      const data = (await res.json().catch(() => ({}))) as { totalUsd?: unknown };
      if (res.ok && typeof data.totalUsd === "number") setTotalUsd(data.totalUsd);
    } catch {
      // Keep the on-screen chat total. The next successful save continues from disk.
    }
  }

  /** Records one finished video at its confirmed USD quote. */
  async function addVideoSpendUsd(amount: number) {
    if (!Number.isFinite(amount) || amount < 0) return;
    // Show it right away. A saved value replaces this when storage answers.
    setVideo((prior) => addVideoSpend(prior, amount));
    try {
      if (standalone) {
        const saved = await addVideoCost(amount);
        if (saved) setVideo(readVideoSpend(saved));
        return;
      }
      const res = await fetch("/api/spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addVideoUsd: amount }),
      });
      const data = (await res.json().catch(() => ({}))) as { video?: unknown };
      if (res.ok && data.video) setVideo(readVideoSpend(data.video));
    } catch {
      // The on-screen total stays for this session.
    }
  }

  return { totalUsd, video, allTimeUsd: allTimeUsd(totalUsd, video), addSpend, addVideoSpend: addVideoSpendUsd };
}

export function usePresets() {
  const [presets, setPresets] = useState<PromptPreset[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (standalone) {
          const saved = await readRecord<PromptPreset[]>("presets");
          if (!cancelled && saved) setPresets(saved);
          return;
        }
        const res = await fetch("/api/presets");
        const data = (await res.json().catch(() => ({}))) as { presets?: PromptPreset[] };
        if (!cancelled && Array.isArray(data.presets)) setPresets(data.presets);
      } catch {
        // An empty preset list is a valid starting point.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function persist(next: PromptPreset[]) {
    setPresets(next);
    if (standalone) return writeRecord("presets", next);
    try {
      await fetch("/api/presets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presets: next }),
      });
    } catch {
      // The list stays in memory for this session.
    }
  }

  function savePreset(name: string, prompt: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const existing = presets.find((preset) => preset.name.toLowerCase() === trimmed.toLowerCase());
    const id = existing?.id ?? crypto.randomUUID();
    const next = existing
      ? presets.map((preset) => (preset.id === existing.id ? { ...preset, name: trimmed, prompt } : preset))
      : [{ id, name: trimmed, prompt }, ...presets];
    void persist(next);
    return id;
  }

  function deletePreset(id: string) {
    void persist(presets.filter((preset) => preset.id !== id));
  }

  return { presets, savePreset, deletePreset };
}
