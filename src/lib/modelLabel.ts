import { usableRates } from "./searchCost";
import { formatRate } from "./pricing";
import type { VeniceModel } from "../types";

export function modelDetails(model: VeniceModel): string {
  const price = !usableRates(model.pricing) ? "Price unavailable" : `${formatRate(model.pricing.inputPerMillionUsd)} in / ${formatRate(model.pricing.outputPerMillionUsd)} out`;
  const tags = [
    model.supportsVision ? "[vision]" : "",
    model.uncensored ? "[uncensored]" : "",
  ].filter(Boolean);
  return tags.length ? `${price}  ${tags.join(" ")}` : price;
}
