import { estimateCostUsd, formatUsd } from "../lib/pricing";
import type { ModelPricing, TokenUsage } from "../types";

export function CostBadge({
  usage,
  pricing,
}: {
  usage: TokenUsage;
  pricing?: ModelPricing | null;
}) {
  const cost = estimateCostUsd(usage, pricing);
  return (
    <div className="cost-badge" title="Estimate based on token usage and model prices from Venice">
      <span className="cost-label">est. cost this chat</span>
      <span className="cost-value">{formatUsd(cost)}</span>
    </div>
  );
}
