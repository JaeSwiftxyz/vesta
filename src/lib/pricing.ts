import type { ModelPricing } from "../types";

export function replyCostUsd(
  promptTokens: number,
  completionTokens: number,
  pricing?: ModelPricing | null
): number {
  if (!pricing) return 0;
  const extended = pricing.extended;
  const useExtended = Boolean(extended && promptTokens > extended.contextTokenThreshold);
  const inputRate = useExtended ? extended!.inputPerMillionUsd : pricing.inputPerMillionUsd;
  const outputRate = useExtended ? extended!.outputPerMillionUsd : pricing.outputPerMillionUsd;
  return (promptTokens / 1_000_000) * (inputRate || 0) + (completionTokens / 1_000_000) * (outputRate || 0);
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0.0000";
  if (amount < 0.0001) return "<$0.0001";
  return `$${amount.toFixed(4)}`;
}

export function formatRate(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0";
  const fixed = amount.toFixed(4).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  if (!fixed.includes(".")) return `$${fixed}.00`;
  const [whole, fraction] = fixed.split(".");
  return fraction.length === 1 ? `$${whole}.${fraction}0` : `$${fixed}`;
}

export function formatBalanceAmount(amount: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return "unavailable";
  const digits = Math.abs(amount) > 0 && Math.abs(amount) < 1 ? 4 : 2;
  return amount.toFixed(digits);
}
