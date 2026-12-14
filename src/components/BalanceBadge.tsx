import { formatBalanceAmount } from "../lib/pricing";
import { InfoTip } from "./InfoTip";

export function BalanceBadge({ usd, diem, needsKey }: { usd: number | null; diem: number | null; needsKey: boolean }) {
  return (
    <div className="cost-badge">
      <div className="stat-heading">
        <span>Venice balance</span>
        <InfoTip label="Venice balance" stat text="What is left to spend with this key, as reported by Venice. USD is paid credit. DIEM is Venice's daily credit from staking. If your key has a spending limit, this shows what the key can still spend under that limit." />
      </div>
      {needsKey || (usd == null && diem == null) ? (
        <p className="stat-status">{needsKey ? "Connect your key to see this" : "Not available"}</p>
      ) : <>
        <div className="cost-line">
          <span className="cost-label">USD</span>
          <span className="cost-value">{usd == null ? "Not available" : `$${formatBalanceAmount(usd)}`}</span>
        </div>
        <div className="cost-line">
          <span className="cost-label">DIEM</span>
          <span className="cost-value">{diem == null ? "Not available" : formatBalanceAmount(diem)}</span>
        </div>
      </>}
    </div>
  );
}
