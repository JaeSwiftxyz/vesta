import path from "node:path";
import { createJsonStore } from "./localStore.js";
import { addVideoSpend, readVideoSpend } from "../src/lib/videoSpend.js";

const MAX_PRESETS = 40;
const MAX_NAME = 80;
const MAX_PROMPT = 20_000;

export function createRecords(dataDir) {
  const spend = createJsonStore(path.join(dataDir, "spend.local.json"), () => ({ totalUsd: 0 }));
  const presets = createJsonStore(path.join(dataDir, "presets.local.json"), () => ({ presets: [] }));

  return {
    async readSpend() {
      const data = await spend.read();
      return { totalUsd: cleanUsd(data?.totalUsd), video: readVideoSpend(data?.video) };
    },
    addSpend(amount) {
      const add = cleanUsd(amount);
      return spend.update(async (data) => ({
        totalUsd: cleanUsd(data?.totalUsd) + add,
        video: readVideoSpend(data?.video),
      }));
    },
    addVideoSpend(amount) {
      return spend.update(async (data) => ({
        totalUsd: cleanUsd(data?.totalUsd),
        video: addVideoSpend(data?.video, Number(amount)),
      }));
    },
    async readPresets() {
      const data = await presets.read();
      return { presets: sanitizePresets(data?.presets) };
    },
    savePresets(list) {
      const next = sanitizePresets(list);
      return presets.update(async () => ({ presets: next }));
    },
  };
}

function cleanUsd(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function sanitizePresets(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_PRESETS).flatMap((item) => {
    const name = String(item?.name || "").trim().slice(0, MAX_NAME);
    const prompt = String(item?.prompt || "").slice(0, MAX_PROMPT);
    const id = String(item?.id || "").trim().slice(0, 80);
    if (!name || !id) return [];
    return [{ id, name, prompt }];
  });
}
