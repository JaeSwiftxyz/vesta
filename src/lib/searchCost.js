export const SEARCH_USD = 0.01;

export function searchCost(web, count) {
  if (web === "off") return { searchFee: 0, searchUncertain: false };
  return { searchFee: (count ?? 0) * SEARCH_USD, searchUncertain: count == null };
}

export function usableRates(rates) {
  return [rates?.inputPerMillionUsd, rates?.outputPerMillionUsd].every(n => Number.isFinite(n) && n >= 0)
    && (rates.inputPerMillionUsd > 0 || rates.outputPerMillionUsd > 0);
}
