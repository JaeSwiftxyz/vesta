import { formatUsd } from "../lib/pricing";

export function CostBadge({
  lastReplyUsd,
  chatUsd,
  allTimeUsd,
  hasReply,
}: {
  lastReplyUsd: number | null;
  chatUsd: number;
  allTimeUsd: number;
  hasReply: boolean;
}) {
  const last =
    lastReplyUsd == null ? (hasReply ? "Not recorded" : "None yet") : formatUsd(lastReplyUsd);
  return (
    <div className="cost-badge" title="Exact cost from Venice token counts and this model's price per 1M tokens">
      <CostLine label="Last reply" value={last} />
      <CostLine label="This chat" value={formatUsd(chatUsd)} />
      <CostLine label="All time" value={formatUsd(allTimeUsd)} />
    </div>
  );
}

function CostLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="cost-line">
      <span className="cost-label">{label}</span>
      <span className="cost-value">{value}</span>
    </div>
  );
}
