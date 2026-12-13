export function readBalances(payload) {
  const root = payload && typeof payload === "object" ? payload : {};
  const data = root.data && typeof root.data === "object" ? root.data : root;
  const balances = data.balances && typeof data.balances === "object" ? data.balances : null;
  if (!balances) return { ok: false, usd: null, diem: null };

  const usd = firstNumber(balances.USD, balances.usd);
  const diem = firstNumber(balances.DIEM, balances.diem);
  if (usd == null && diem == null) return { ok: false, usd: null, diem: null };
  return { ok: true, usd, diem };
}

function firstNumber(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}
