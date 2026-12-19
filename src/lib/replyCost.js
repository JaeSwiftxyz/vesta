/** Compact cost label for an assistant reply bubble. Returns null when the
 * saved message has no recorded cost, so older chats stay unmarked. */
export function replyCostTag(costUsd, costUnknown) {
  if (costUsd == null) return null;
  if (costUnknown) return "Unknown";
  if (!Number.isFinite(costUsd) || costUsd <= 0) return "$0.0000";
  if (costUsd < 0.0001) return "<$0.0001";
  return "$" + costUsd.toFixed(4);
}
