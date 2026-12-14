import { formatUsd } from "../lib/pricing";
import { InfoTip } from "./InfoTip";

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
    <div className="cost-badge">
      <div className="stat-heading">
        <span>Estimated cost</span>
        <InfoTip label="Estimated cost" stat text="Estimates based on Venice's listed model prices. Last reply is your most recent answer, This chat is this conversation, All time is everything saved on this device. Your exact charges are on your Venice account." />
      </div>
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
