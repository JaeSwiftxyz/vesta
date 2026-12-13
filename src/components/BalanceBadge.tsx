import { formatBalanceAmount } from "../lib/pricing";

export function BalanceBadge({ usd, diem }: { usd: number | null; diem: number | null }) {
  return (
    <div className="cost-badge" title="Remaining balance on this API key">
      <div className="cost-line">
        <span className="cost-label">USD</span>
        <span className="cost-value">{usd == null ? "unavailable" : `$${formatBalanceAmount(usd)}`}</span>
      </div>
      <div className="cost-line">
        <span className="cost-label">DIEM</span>
        <span className="cost-value">{formatBalanceAmount(diem)}</span>
      </div>
    </div>
  );
}
