import { formatUsdOrUnknown, formatUsd } from "../lib/pricing";
import type { VideoSpend } from "../lib/videoSpend.js";
import { InfoTip } from "./InfoTip";

export const costTip =
  "Estimates include model usage, confirmed searches at about $0.01 each and video quotes. Totals exclude unconfirmed fees and unpriced usage. Last reply is your most recent answer, This chat is this conversation, Last video is your latest finished video, and Videos is all video spend. All time includes chat, image and video estimates saved on this device. Unknown means Vesta could not find a price for the model that replied. Your exact charges are on your Venice account.";

export function CostBadge({
  lastReplyUsd,
  lastReplyCostUnknown,
  chatUsd,
  allTimeUsd,
  hasReply,
  video,
  view = "chat",
}: {
  lastReplyUsd: number | null;
  lastReplyCostUnknown?: boolean;
  chatUsd: number;
  allTimeUsd: number;
  hasReply: boolean;
  video: VideoSpend;
  view?: "chat" | "video";
}) {
  const last =
    lastReplyUsd == null
      ? hasReply
        ? "Not recorded"
        : "None yet"
      : formatUsdOrUnknown(lastReplyUsd, lastReplyCostUnknown);
  const lastVideo = video.lastUsd == null ? "None yet" : formatUsd(video.lastUsd);
  const showChat = view === "chat";
  const showVideo = view === "video" || video.count > 0;
  return (
    <div className="cost-badge">
      <div className="stat-heading">
        <span>Estimated cost</span>
        <InfoTip label="Estimated cost" stat text={costTip} />
      </div>
      {showChat && <CostLine label="Last reply" value={last} />}
      {showChat && <CostLine label="This chat" value={formatUsd(chatUsd)} />}
      {showVideo && <CostLine label="Last video" value={lastVideo} />}
      {showVideo && <CostLine label="Videos" value={formatUsd(video.totalUsd)} />}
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
