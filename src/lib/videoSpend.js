// Video spend is kept next to the chat total. The chat total is never changed
// by a video, and ALL TIME is the sum of both.

function clean(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function emptyVideoSpend() {
  return { totalUsd: 0, lastUsd: null, count: 0 };
}

/** Accepts anything that was stored before and returns a safe record. */
export function readVideoSpend(raw) {
  if (!raw || typeof raw !== "object") return emptyVideoSpend();
  const last = raw.lastUsd;
  const count = Number(raw.count);
  return {
    totalUsd: clean(raw.totalUsd),
    lastUsd: typeof last === "number" && Number.isFinite(last) && last >= 0 ? last : null,
    count: Number.isSafeInteger(count) && count > 0 ? count : 0,
  };
}

/** Adds one finished video. Invalid or negative amounts are ignored. */
export function addVideoSpend(prior, amount) {
  const now = readVideoSpend(prior);
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) return now;
  return { totalUsd: now.totalUsd + amount, lastUsd: amount, count: now.count + 1 };
}

/** Chat, image and video estimates saved on this device. */
export function allTimeUsd(chatUsd, video) {
  return clean(chatUsd) + readVideoSpend(video).totalUsd;
}
