export type VideoSpend = { totalUsd: number; lastUsd: number | null; count: number };

export function emptyVideoSpend(): VideoSpend;
export function readVideoSpend(raw: unknown): VideoSpend;
export function addVideoSpend(prior: unknown, amount: unknown): VideoSpend;
export function allTimeUsd(chatUsd: unknown, video: unknown): number;
