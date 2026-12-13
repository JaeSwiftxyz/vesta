import type { ModelPricing, TokenUsage } from "../types";

export function estimateCostUsd(usage: TokenUsage, pricing?: ModelPricing | null): number {
  if (!pricing) return 0;
  const input = (usage.promptTokens / 1_000_000) * (pricing.inputPerMillionUsd || 0);
  const output = (usage.completionTokens / 1_000_000) * (pricing.outputPerMillionUsd || 0);
  return input + output;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0.0000";
  if (amount < 0.0001) return "<$0.0001";
  return `$${amount.toFixed(4)}`;
}
