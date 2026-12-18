import { usableRates } from "./searchCost";
import type { ModelPricing } from "../types";

export function replyCostUsd(
  promptTokens: number,
  completionTokens: number,
  pricing?: ModelPricing | null
): number | null {
  if (!pricing) return null;
  const extended = pricing.extended;
  const useExtended = Boolean(extended && promptTokens > extended.contextTokenThreshold);
  if (!usableRates(useExtended ? extended : pricing)) return null;
  const inputRate = useExtended ? extended!.inputPerMillionUsd : pricing.inputPerMillionUsd;
  const outputRate = useExtended ? extended!.outputPerMillionUsd : pricing.outputPerMillionUsd;
  return (promptTokens / 1_000_000) * (inputRate || 0) + (completionTokens / 1_000_000) * (outputRate || 0);
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0.0000";
  if (amount < 0.0001) return "<$0.0001";
  return `$${amount.toFixed(4)}`;
}

/** Shows the same format as formatUsd, but "Unknown" when Vesta could not
 * price the reply (the served model's rates were not in Venice's model
 * list). Never shows $0.0000 for an unknown price, since that would read
 * as free rather than unmeasured. */
export function formatUsdOrUnknown(amount: number, unknown?: boolean): string {
  return unknown ? "Unknown" : formatUsd(amount);
}

export function formatRate(amount: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return "Price unavailable";
  if (amount <= 0) return "$0";
  if (amount < 0.0001) return "$" + String(amount);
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
