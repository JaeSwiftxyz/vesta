import { formatUsdOrUnknown, formatUsd } from "../lib/pricing";
import { InfoTip } from "./InfoTip";

export function CostBadge({
  lastReplyUsd,
  lastReplyCostUnknown,
  chatUsd,
  allTimeUsd,
  hasReply,
}: {
  lastReplyUsd: number | null;
  lastReplyCostUnknown?: boolean;
  chatUsd: number;
  allTimeUsd: number;
  hasReply: boolean;
}) {
  const last =
    lastReplyUsd == null
      ? hasReply
        ? "Not recorded"
        : "None yet"
      : formatUsdOrUnknown(lastReplyUsd, lastReplyCostUnknown);
  return (
    <div className="cost-badge">
      <div className="stat-heading">
        <span>Estimated cost</span>
        <InfoTip label="Estimated cost" stat text="Estimates include model usage and confirmed searches at about $0.01 each. Totals exclude unconfirmed fees and unpriced usage. Last reply is your most recent answer, This chat is this conversation, All time is everything saved on this device. Unknown means Vesta could not find a price for the model that replied. Your exact charges are on your Venice account." />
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
